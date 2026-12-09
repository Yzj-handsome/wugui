# 智寻校园失物归还

[打开腾讯云网页版](https://zhixun-qinghe-env-d0gzjtmlc3ed3d7bc.webapps.tcloudbase.com/zhixun-ui-preview/)

首次进入腾讯云测试域名时，按页面提示选择「确定访问」。在智寻右上角注册账号。使用相同账号登录另一台设备即可查看自己的发布、申请和消息。账号名不代表已通过学校身份认证。

## 数据与代码

- `web/` 为完整静态网页。默认请求腾讯云接口。加上 `?mode=demo` 可使用浏览器内的合成数据。两种模式的数据独立。
- `backend/` 为 Node.js HTTP 云函数。它复用 `web/js/demo.js` 中的业务规则，并在服务端传入真实会话身份和云数据库状态。普通账号只能处理自己有权处理的记录。
- `schema.sql` 建立独立 PostgreSQL schema。账号、会话、业务记录与 JPEG 分表存储。密码使用带随机盐的 scrypt 派生值，会话令牌仅按哈希入库，14 天到期，退出后即时撤销。照片随业务事务提交，读图时重新核对相关物品或认领的访问权限。
- `wechat/` 是微信原生页面的界面片段。随包的已接通云端并验收的客户端是 `web/`。

## 本地验证

使用 Node.js 20.19 或更高版本，在解压目录运行以下命令，无需安装 npm 依赖。

```sh
npm test
npm run build
```

若需在本机预览演示界面，运行 `python -m http.server 8000 --directory web`，在浏览器打开 `http://localhost:8000/?mode=demo`。

## 部署到本项目现有环境

环境是 `qinghe-env-d0gzjtmlc3ed3d7bc`（上海）。云函数为 `zhixun-service`。云函数执行角色使用临时凭证调用该环境的 `tcb:ExecutePGSql`。包中没有云密钥。账号与凭证表只供服务端访问。

1. 使用已获授权的 CloudBase CLI 登录。在环境的 PostgreSQL 管理端执行 `schema.sql`。该迁移可重复执行。
2. 运行 `npm run build`。将 `build/function` 部署为 Node.js 20.19 **HTTP 云函数**。启动文件为 `scf_bootstrap`，端口为 9000。更新现有函数时运行下面第一条命令。
3. 在腾讯云 HTTP 网关将 `/zhixun-service` 配置为 `WEB_SCF`，目标为同名函数。用户登录由函数校验，网关负责跨域响应头。前后端的域名配置分别在 `web/js/cloud.js` 与 `backend/http.mjs`。
4. 执行第二条命令发布网页。只上传 `web/`。不要把后端代码、管理脚本或数据库配置上传为静态文件。

```sh
tcb fn deploy zhixun-service --httpFn --dir build/function --force --install-dependency false -e qinghe-env-d0gzjtmlc3ed3d7bc
tcb hosting deploy web zhixun-ui-preview -e qinghe-env-d0gzjtmlc3ed3d7bc
```

## 服务点账号

新注册的账号统一为普通用户，普通拾物由发布者审核。对证件等敏感物品和已入库物品，需要先由运营者在线下确认服务点人员身份。再在数据库管理端执行以下语句，将占位符替换为该人员已注册的账号名。返回一行即表示授权成功。改回 `student` 即可撤销权限。服务端在每次请求时读取当前角色。

```sql
update zhixun.accounts set role='desk' where name='替换为已核实的账号名' returning id, name, role;
```

## 线上验收

`node scripts/test-live.mjs` 会在上述环境创建两个随机命名的测试账号，并实际写入测试物品、照片、消息、申请与交接记录。它验证未登录访问、管理员权限、重复发布、跨账号可见性、凭证查看与失效、站内消息、交接码、重新登录和退出。归还后的记录仍保留交接历史，测试日志的批次名可用于识别测试数据。

当前试点版本从数据库读取业务记录快照，写入时只提交差异，并以版本号防止并发覆盖。扩大使用范围前，应实测数据量和并发增长后的延迟，尤其是列表检索和热点统计。现有版本未提供自助找回密码。
