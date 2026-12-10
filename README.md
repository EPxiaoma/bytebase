# Bytebase

数据库研发协作与变更管理平台。以下说明如何在本地运行与构建本项目。

## 环境要求

- **Go**：1.27+（项目使用 `go 1.27.4`）
- **Node.js & pnpm**：Node.js 26+，建议安装 `pnpm@12.23.0`（见 `frontend/package.json`）
- **PostgreSQL**：用于存储元数据（推荐通过 `PG_URL` 连接外部 PostgreSQL；若未配置，则需本机提供 PostgreSQL 可执行文件以启动内嵌实例）

### 安装 Go

- **macOS（Homebrew）**：
  ```bash
  brew install go
  ```
- **官网安装包（macOS / Linux / Windows）**：前往 [https://go.dev/dl/](https://go.dev/dl/) 下载对应系统安装包（Linux 可解压到 `/usr/local/go` 并将 `/usr/local/go/bin` 加入 `PATH`）。
- 验证安装：
  ```bash
  go version
  ```

### 安装 Node.js 与 pnpm

- **macOS（Homebrew）**：
  ```bash
  brew install node
  ```
- **nvm（macOS / Linux）**：
  ```bash
  nvm install 26 && nvm use 26
  ```
- **官网安装包（macOS / Linux / Windows）**：前往 [https://nodejs.org/](https://nodejs.org/) 下载安装。
- 安装 `pnpm`（二选一）：
  ```bash
  corepack enable && corepack prepare pnpm@12.23.0 --activate
  # 或
  npm install -g pnpm@12.23.0
  ```
- 验证安装：
  ```bash
  node -v && pnpm -v
  ```

## 环境变量配置（可选）

如需使用外部 PostgreSQL 存储元数据，可基于模板创建 `.env`：

```bash
cp .env.example .env
```

按需填写 `PG_URL` 等配置。服务端启动时会自动从当前工作目录加载 `.env`，已存在的系统环境变量优先级更高。

## 本地开发运行（前后端分离）

### 1. 启动后端（默认端口 `8080`）

若已在 `.env` 或环境变量中配置了 `PG_URL`：

```bash
go run ./backend/bin/server/main.go --port 8080
```

若使用本地数据目录（未配置 `PG_URL`），请先创建目录并传入**绝对路径**（`go run` 会将相对 `--data` 解析到临时编译目录下）：

```bash
mkdir -p ./bytebase-build/data
go run ./backend/bin/server/main.go --port 8080 --data "$(pwd)/bytebase-build/data"
```

### 2. 启动前端（默认端口 `3000`）

前端开发服务器会自动将 `/api`、`/v1`、`/hook`、`/lsp` 请求代理到 `http://localhost:8080`：

```bash
pnpm --dir frontend install
pnpm --dir frontend dev
```

启动后访问：[http://localhost:3000](http://localhost:3000)

## 打包单二进制运行（前后端一体）

构建包含前端静态资源的单二进制产物：

```bash
./scripts/build_bytebase.sh ./bytebase-build
go build -o ./bytebase-build/bytebase ./backend/bin/server/main.go
```

运行服务端（默认监听 `8080`，可通过 `--data <dir>` 指定数据目录，默认位于二进制同级目录；同时会自动加载当前工作目录下的 `.env`）：

```bash
./bytebase-build/bytebase --port 8080
```

启动后访问：[http://localhost:8080](http://localhost:8080)

## Docker 运行（可选）

构建镜像：

```bash
./scripts/build_bytebase_docker.sh
```
