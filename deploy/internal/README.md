# 内部数据库平台部署与飞书登录对接指南

本目录提供精简后的公司内部数据库平台（单项目、4 种数据库引擎、库表同步强制审批）的部署配置与后续飞书 SSO 对接说明。

## 一、已保留的核心功能

- **实例管理**：仅支持 `MySQL`、`PostgreSQL`、`Oracle`、`Redis`（前后端双端白名单校验）
- **数据库管理**：查看库表结构与变更历史
- **库表同步**：跨库 / SQL 差异比对并生成 DDL，提交审批后执行（已禁止跳过审批自动下发）
- **同步审批**：审核库表同步工单并查看执行日志
- **成员管理**：管理平台成员与角色（当前保留账号注册/登录）

## 二、本地构建与启动

### 1. 构建前端与后端

```bash
# 构建前端静态资源（嵌入到后端二进制）
pnpm --dir frontend install
pnpm --dir frontend build

# 编译后端二进制（带 embed_frontend 标签）
go build -tags embed_frontend -ldflags "-w -s" -o ./bytebase-build/bytebase ./backend/bin/server/main.go
```

### 2. 使用 Docker Compose 部署

1. 将编译好的二进制打包为内部镜像（例如 `internal-db-platform:latest`），或推送至公司私有镜像仓库。
2. 在 [docker-compose.yml](./docker-compose.yml) 同级目录创建 `.env`：

```bash
METADATA_DB_PASSWORD=your-strong-password
EXTERNAL_URL=https://db.company.internal
INTERNAL_IMAGE=registry.company.internal/ops/db-platform:latest
APP_PORT=8080
```

3. 启动服务：

```bash
docker compose -f deploy/internal/docker-compose.yml up -d
```

访问 `http://localhost:8080`（或配置的 `EXTERNAL_URL`），首个注册账号自动成为管理员，登录后自动进入默认单项目页面。

## 三、后期对接飞书账号登录（OAuth2 / OIDC）

本平台已完整保留后端 `idp`（OAuth2 / OIDC）与 `oauth2` 回调路由，后期接入飞书只需 3 步：

1. **飞书开放平台创建企业自建应用**
   - 开启网页应用能力，获取 `App ID`（Client ID）与 `App Secret`（Client Secret）。
   - 在「安全设置 → 重定向 URL」中填入：
     `https://<你的域名>/oauth/callback`（或 OIDC 模式下的 `/oidc/callback`）。
   - 开通获取用户基本信息与邮箱权限（如 `contact:user.email:readonly`）。

2. **通过 API 注册飞书身份提供商（IDP）**
   - 飞书 OAuth2 端点：
     - Authorization URL: `https://open.feishu.cn/open-apis/authen/v1/authorize`
     - Token URL: `https://open.feishu.cn/open-apis/authen/v1/oidc/access_token`
     - UserInfo URL: `https://open.feishu.cn/open-apis/authen/v1/user_info`
   - 调用平台 `POST /v1/identityProviders` 创建 OAuth2 类型的 IDP，将 `email` / `name` 字段映射到飞书返回字段。

3. **关闭邮箱自助注册**
   - 验证飞书扫码/一键登录正常后，调用 `PATCH /v1/settings/WORKSPACE_PROFILE` 将 `disallowSignup` 设为 `true`，即可全员切换为飞书账号登录。
