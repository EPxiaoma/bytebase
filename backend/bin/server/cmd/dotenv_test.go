package cmd

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func unsetEnvForTest(t *testing.T, keys ...string) {
	t.Helper()
	for _, k := range keys {
		t.Setenv(k, "")
		require.NoError(t, os.Unsetenv(k))
	}
}

func TestLoadDotEnv_MissingFile(t *testing.T) {
	loaded, err := loadDotEnv(filepath.Join(t.TempDir(), ".env"))
	require.NoError(t, err)
	require.Equal(t, 0, loaded)
}

func TestLoadDotEnv_ValidAndPrecedence(t *testing.T) {
	keys := []string{
		"DOTENV_TEST_PG_URL",
		"DOTENV_TEST_EXPORTED",
		"DOTENV_TEST_SINGLE",
		"DOTENV_TEST_DOUBLE",
		"DOTENV_TEST_COMMENT",
		"DOTENV_TEST_EMPTY",
		"DOTENV_TEST_PRESET",
	}
	unsetEnvForTest(t, keys...)
	t.Setenv("DOTENV_TEST_PRESET", "from-shell")

	envPath := filepath.Join(t.TempDir(), ".env")
	content := "\uFEFF" + `
# Full-line comment

DOTENV_TEST_PG_URL=postgresql://user:p#ss@db.example.com:5432/dbhub?sslmode=require&options=1
export DOTENV_TEST_EXPORTED=hello
DOTENV_TEST_SINGLE='keep \n literally # and spaces '
DOTENV_TEST_DOUBLE="line1\nline2\t\"quoted\"\\"
DOTENV_TEST_COMMENT=plain-value   # inline comment
DOTENV_TEST_EMPTY=
DOTENV_TEST_PRESET=from-dotenv
`
	require.NoError(t, os.WriteFile(envPath, []byte(content), 0o600))

	loaded, err := loadDotEnv(envPath)
	require.NoError(t, err)
	require.Equal(t, 6, loaded)

	require.Equal(t, "postgresql://user:p#ss@db.example.com:5432/dbhub?sslmode=require&options=1", os.Getenv("DOTENV_TEST_PG_URL"))
	require.Equal(t, "hello", os.Getenv("DOTENV_TEST_EXPORTED"))
	require.Equal(t, `keep \n literally # and spaces `, os.Getenv("DOTENV_TEST_SINGLE"))
	require.Equal(t, "line1\nline2\t\"quoted\"\\", os.Getenv("DOTENV_TEST_DOUBLE"))
	require.Equal(t, "plain-value", os.Getenv("DOTENV_TEST_COMMENT"))
	val, ok := os.LookupEnv("DOTENV_TEST_EMPTY")
	require.True(t, ok)
	require.Equal(t, "", val)
	require.Equal(t, "from-shell", os.Getenv("DOTENV_TEST_PRESET"))
}

func TestLoadDotEnv_Errors(t *testing.T) {
	cases := []struct {
		name    string
		content string
		wantErr string
	}{
		{
			name:    "missing equals",
			content: "GOOD=1\nNOT_A_PAIR\n",
			wantErr: ":2:",
		},
		{
			name:    "invalid key",
			content: "1BAD=value\n",
			wantErr: ":1:",
		},
		{
			name:    "unterminated double quote",
			content: "BAD=\"unterminated\n",
			wantErr: ":1:",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			unsetEnvForTest(t, "GOOD", "BAD")
			envPath := filepath.Join(t.TempDir(), ".env")
			require.NoError(t, os.WriteFile(envPath, []byte(tc.content), 0o600))

			_, err := loadDotEnv(envPath)
			require.Error(t, err)
			require.Contains(t, err.Error(), tc.wantErr)
		})
	}
}
