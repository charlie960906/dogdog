// 把舊版網站（_legacy/）用到的 Tailwind + daisyUI class 預先編譯成 _legacy/css/tailwind.css
// 取代原本的 @tailwindcss/browser（每次開頁面都在瀏覽器裡即時編譯，又慢又會閃一下沒樣式的畫面）和整包 daisyUI CDN。
// 設定和 React 版（src/styles/app.css）相同，兩個版本的樣式一致；主題顏色仍寫在 _legacy/css/style.css。
// 用法：npm run build:legacy-css（改了舊版 HTML / JS 的 class 之後要重跑一次）
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, optimize } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '_legacy');
const outFile = path.join(root, 'css', 'tailwind.css');

const input = `
@import "tailwindcss" source(none);
@plugin "daisyui" { themes: false; }
`;
const compiler = await compile(input, { base: root, onDependency() {} });

const scanner = new Scanner({
  sources: [
    { base: root, pattern: '*.html', negated: false },
    { base: path.join(root, 'js'), pattern: '**/*.js', negated: false },
  ],
});
const candidates = scanner.scan();
const { code } = optimize(compiler.build(candidates), { minify: true });

const banner = '/* 由 scripts/build-legacy-css.mjs 產生，請勿手動修改 */\n';
const prev = await readFile(outFile, 'utf8').catch(() => '');
await writeFile(outFile, banner + code);
console.log(`已輸出 ${path.relative(process.cwd(), outFile)}（${(code.length / 1024).toFixed(1)} KB，${candidates.length} 個 class 候選）${prev ? '' : '（新檔）'}`);
