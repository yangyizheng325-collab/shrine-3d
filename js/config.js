// 部署配置：只有这一行要改。
// 1) 先把 worker 部署到 Cloudflare，拿到形如 https://shrine-scene.xxx.workers.dev 的地址
// 2) 把地址填到下面，去掉末尾的斜杠；再把这个文件一起上传到 GitHub
// 3) 留空字符串 "" 表示不接云端，只能本机保存
export const CONFIG = {
  API_BASE: 'https://shrine-scene.yangyizheng325.workers.dev'
};
