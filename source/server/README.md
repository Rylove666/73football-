# 73ML 授权服务器

给 App 做「服务端管控」用：App 每次启动把设备码发给这里，服务器决定这台设备能不能用、用到哪天、能用哪些功能。
改完立刻生效，不用重新打包 APK。

## 一、跑起来（3 条命令）

需要一台能上网的机器（VPS / 旧电脑 / 树莓派都行），装 Node.js 16+：

```bash
export ADMIN_SECRET='换成你的管理密码'
export TOKEN_SECRET='随便一串随机字符'
export PORT=8787
node server.js
```

看到 `73ML 授权服务器已启动` 就成了。数据存在同目录 `data.json`。

## 二、让 App 连上

1. 打开 App → 社区 → 管理员登录（用你的 GitHub 令牌）
2. 首页「🛡️ 管理后台」→「🌐 授权服务器」
3. 填 **服务器地址**（如 `https://你的域名` 或 `http://1.2.3.4:8787`）和 **管理密码**（就是上面的 `ADMIN_SECRET`）
4. 点「保存地址」

之后 App 每次启动都会问服务器。**没授权的设备会直接变成只读**。

## 三、日常管理

在同一个后台里：
- 填对方设备码 →「授权30天」/「永久授权」/「禁用」/「解禁」
- 「拉取设备列表」看所有登记过的设备、到期时间、状态

设备码在 App 后台的「我的设备码」里，让对方截图发你。

## 四、接口（想自己写后台也能用）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/verify` | `{code}` → `{ok, reason, expireAt, features}` |
| GET | `/api/health` | 探活 |
| GET | `/api/admin/devices` | 设备列表 |
| POST | `/api/admin/grant` | `{code, days}`，days=0 永久 |
| POST | `/api/admin/block` | `{code, blocked}` |
| POST | `/api/admin/features` | `{features:{money,youth,transfer,contract}}` |
| POST | `/api/admin/remove` | `{code}` |

管理接口都要带请求头 `X-Admin-Secret: <ADMIN_SECRET>`。

## 五、部署到公网

**有 VPS**：直接 `node server.js`，用 nginx 反代 + HTTPS（Let's Encrypt 免费证书）。别忘了 `systemctl` 或 `pm2` 守护。

**没有 VPS**：可以用 Cloudflare Tunnel 把家里电脑暴露出去（免费、自带 HTTPS）：
```bash
cloudflared tunnel --url http://localhost:8787
```
拿到 `https://xxx.trycloudflare.com` 填进 App 即可（临时地址，重启会变）。

**注意**：Android 9+ 默认禁止明文 HTTP，App 已开启 `usesCleartextTraffic`，所以 `http://` 也能用；但公网强烈建议上 HTTPS，否则设备码和管理密码会明文传输。

## 六、能力边界（重要）

- **能**：实时禁用/授权某台设备、授权到期、按功能开关、换设备立即失效
- **不能**：防止有人改包绕过。客户端校验永远可以被 patch 掉。要真正防破解，核心功能必须在服务器上算（存档是本地大文件，传服务器不现实，也不利于隐私）
- **建议**：把它当「授权管理」而不是「防盗版」。对正常用户足够，对专业破解者只是提高门槛

## 七、不想自己买服务器？用 Cloudflare Workers（免费）

`worker.js` 是同一套接口的 Cloudflare 版本，**不需要服务器、不需要信用卡、自带 HTTPS**。

1. 注册 https://dash.cloudflare.com
2. Workers & Pages → Create → Worker → 起名 → Deploy
3. Edit code → 把 `worker.js` 全部粘进去 → Deploy
4. Settings → Variables and Secrets：
   - `ADMIN_SECRET` = 你的管理密码
   - `TOKEN_SECRET` = 随便一串随机字符
5. Settings → Bindings → Add → **KV Namespace**，变量名填 `ML73`
   （没有就先 Create namespace）
6. 复制 Worker 地址（`https://xxx.workers.dev`），填进 App 的「授权服务器」

免费额度：每天 10 万次读写，小圈子完全够；KV 存储 1GB。

**注意**：改了 `worker.js` 要重新 Deploy 才生效；KV 里的数据不会丢。
