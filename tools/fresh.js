// GitHub 让浏览器把网页存 10 分钟，刚发布的东西会看不到。网站上放一个 build.txt 写着是哪次提交，
// 网页一打开就去对一下，自己是旧的就重新取一次；发布工具也靠它判断上线没有
export default function fresh() {
  const v = process.env.GITHUB_SHA || Date.now().toString(36);
  return {
    name: "fresh",
    apply: "build",
    generateBundle() { this.emitFile({ type: "asset", fileName: "build.txt", source: v }); },
    transformIndexHtml: () => [{
      tag: "script", injectTo: "head",
      children: `fetch("/build.txt?"+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.text():"").then(v=>{if(v&&v!=="${v}"&&sessionStorage.fresh!==v&&!document.documentElement.classList.contains("live")){sessionStorage.fresh=v;location.reload()}}).catch(()=>{})`,
    }],
  };
}
