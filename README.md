# 回忆里的神社 · 部署说明

整套东西分两半：

- **页面**（`index.html` + `js/`）：放 GitHub Pages，谁都能打开逛。
- **场景存哪儿**（`worker/worker.js`）：放 Cloudflare Worker + KV，大家打开页面时从这儿读；老板编辑后存到这儿，别人刷新就看见。

不接云端也能跑，但改动只存在自己电脑上（localStorage），别人看不到。

---

## 第 1 步：Cloudflare 建 Worker（存数据用）

1. 打开 <https://dash.cloudflare.com> 注册/登录。
2. 左侧 **Workers & Pages** → **创建** → **创建 Worker**，名字填 `shrine-scene` → 先点「部署」。
3. 部署完点 **编辑代码**，把 `worker/worker.js` 全文粘进去，**部署**。
4. 左侧 **存储和数据库** → **KV** → 创建一个命名空间，名字随意（比如 `shrine-data`）。
5. 回到 Worker → **设置** → **绑定** → 添加 **KV 命名空间**：
   - 变量名填 `SCENE_KV`
   - 命名空间选刚建的那个
6. 还在 **设置** 里 → **变量和密钥** → 添加一个**密钥**（Secret）：

   | 变量名 | 值 |
   |---|---|
   | `EDIT_KEY` | 老板自己想一个编辑口令 |

   这个口令就是进编辑模式要输的那个，别用太简单的。
7. 回到 Worker 首页，记下它的网址，形如
   `https://shrine-scene.你的子域.workers.dev`。

> 验证：浏览器打开 `<网址>/auth` 会报错，这正常（那个接口只收 POST）。打开 `<网址>/` 看到 `{"ok":true,...}` 就说明活着。

## 第 2 步：把 Worker 地址填进页面

打开 `js/config.js`，把地址填到 `API_BASE`：

```js
export const CONFIG = {
  API_BASE: 'https://shrine-scene.你的子域.workers.dev'
};
```

## 第 3 步：页面放 GitHub Pages

1. 在 GitHub 新建一个仓库（公开/私有都行，Pages 免费账户建议公开）。
2. 把本文件夹里的 `index.html` 和 `js/` 两个东西上传到仓库根目录（**保持 `js/` 这个目录结构**）。
3. 仓库 **Settings → Pages** → Source 选 **Deploy from a branch** → 分支选 `main`、目录选 `/ (root)` → **Save**。
4. 等一两分钟，Pages 页面会给出网址，形如
   `https://你的用户名.github.io/仓库名/`。

这个网址就是给朋友们的链接。发过去就能逛。

## 第 4 步：老板自己调场景

1. 打开上面的网址（或本地打开 `index.html`）。
2. 点右上角 **编辑场景**，输入 `EDIT_KEY`。
3. 左边/右边面板：加物件、点选、拖动、改坐标/转向/大小/颜色/名字。
4. 改完点 **保存到云端** —— 这一步做了，别人刷新页面才看得到新样子。
5. **导出场景** 会下载一份 JSON 当备份，换电脑或想恢复时用 **导入场景**。

---

## 本地调试

```
python -m http.server 8777
# 浏览器打开 http://127.0.0.1:8777/index.html
```

带 `?selftest=1` 会自动跑一遍自检，页面标题变成 `SELFTEST OK` 就是全过。

## 常见问题

- **别人打开是空白 / 转圈**：先确认 `js/config.js` 里的 `API_BASE` 地址正确、Worker 已部署；浏览器控制台（F12）会报具体原因。
- **保存提示口令不对**：`EDIT_KEY` 输错了，重新输入。
- **GitHub Pages 国内打不开**：可改用 Cloudflare Pages 放同样的 `index.html` + `js/`，操作类似（Workers & Pages → 创建 → Pages → 上传资源）。
- **想让页面和接口同域**：也可以把 `index.html` + `js/` 直接放进 Worker 的静态资源，不过现在这样分开也行。

## 文件清单

| 文件 | 干啥的 |
|---|---|
| `index.html` | 页面（含样式） |
| `js/app.js` | 场景搭建、游览、编辑、自检 |
| `js/config.js` | 填 Worker 地址（**部署前要改**） |
| `js/store.js` | 云端/本机存取 |
| `js/vendor/three.module.min.js` | Three.js 0.160（本地，不联网） |
| `worker/worker.js` | Cloudflare Worker 源码（粘贴用） |
| `worker/wrangler.jsonc` | 用 wrangler 命令行部署时的配置（不用命令行可忽略） |
| `tools/cdp_shot.mjs` | 开发时截图自检用，不用部署 |
