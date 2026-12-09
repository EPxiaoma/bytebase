package cmd

import (
	"bufio"
	"os"
	"strings"
	"unicode"

	"github.com/pkg/errors"
)

// loadDotEnv reads KEY=VALUE pairs from path and sets any variable not already
// present in the process environment. A missing file is treated as a no-op.
func loadDotEnv(path string) (int, error) {
	f, err := os.Open(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return 0, nil
		}
		return 0, errors.Wrapf(err, "failed to open %s", path)
	}
	defer func() {
		_ = f.Close()
	}()

	scanner := bufio.NewScanner(f)
	// Support long values such as PEM keys or long connection strings.
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)

	loaded := 0
	lineNum := 0
	for scanner.Scan() {
		lineNum++
		line := scanner.Text()
		if lineNum == 1 {
			line = strings.TrimPrefix(line, "\uFEFF")
		}

		key, val, ok, err := parseDotEnvLine(line)
		if err != nil {
			return loaded, errors.Wrapf(err, "%s:%d", path, lineNum)
		}
		if !ok {
			continue
		}

		if _, exists := os.LookupEnv(key); !exists {
			if err := os.Setenv(key, val); err != nil {
				return loaded, errors.Wrapf(err, "%s:%d: failed to set %s", path, lineNum, key)
			}
			loaded++
		}
	}
	if err := scanner.Err(); err != nil {
		return loaded, errors.Wrapf(err, "failed to read %s", path)
	}
	return loaded, nil
}

func parseDotEnvLine(raw string) (key string, val string, ok bool, err error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || strings.HasPrefix(trimmed, "#") {
		return "", "", false, nil
	}

	if rest, hasExport := strings.CutPrefix(trimmed, "export"); hasExport && len(rest) > 0 && (rest[0] == ' ' || rest[0] == '\t') {
		trimmed = strings.TrimLeft(rest, " \t")
	}

	rawKey, rawVal, hasEq := strings.Cut(trimmed, "=")
	if !hasEq {
		return "", "", false, errors.New("expected KEY=VALUE")
	}

	key = strings.TrimSpace(rawKey)
	if !isValidEnvKey(key) {
		return "", "", false, errors.Errorf("invalid environment variable name %q", key)
	}

	val, err = parseDotEnvValue(rawVal)
	if err != nil {
		return "", "", false, err
	}
	return key, val, true, nil
}

func isValidEnvKey(key string) bool {
	if key == "" {
		return false
	}
	for i := 0; i < len(key); i++ {
		c := key[i]
		isLetter := (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '_'
		isDigit := c >= '0' && c <= '9'
		if i == 0 {
			if !isLetter {
				return false
			}
		} else if !isLetter && !isDigit {
			return false
		}
	}
	return true
}

func parseDotEnvValue(raw string) (string, error) {
	v := strings.Trim(raw, " \t\r")
	if v == "" {
		return "", nil
	}

	switch v[0] {
	case '\'':
		if len(v) < 2 || v[len(v)-1] != '\'' {
			return "", errors.New("unterminated single-quoted value")
		}
		return v[1 : len(v)-1], nil
	case '"':
		if len(v) < 2 || v[len(v)-1] != '"' {
			return "", errors.New("unterminated double-quoted value")
		}
		return unescapeDoubleQuoted(v[1 : len(v)-1]), nil
	default:
		// Strip inline comments only when '#' is preceded by whitespace so '#'
		// inside unquoted passwords or URLs is preserved.
		for i := 0; i < len(v); i++ {
			if v[i] == '#' && i > 0 && unicode.IsSpace(rune(v[i-1])) {
				v = v[:i]
				break
			}
		}
		return strings.TrimRight(v, " \t\r"), nil
	}
}

func unescapeDoubleQuoted(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) {
			switch s[i+1] {
			case 'n':
				_ = b.WriteByte('\n')
				i++
				continue
			case 'r':
				_ = b.WriteByte('\r')
				i++
				continue
			case 't':
				_ = b.WriteByte('\t')
				i++
				continue
			case '"':
				_ = b.WriteByte('"')
				i++
				continue
			case '\\':
				_ = b.WriteByte('\\')
				i++
				continue
			default:
				_ = b.WriteByte(s[i])
				continue
			}
		}
		_ = b.WriteByte(s[i])
	}
	return b.String()
}
