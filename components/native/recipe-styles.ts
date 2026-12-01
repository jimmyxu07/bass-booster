export const recipeStyles = `:root{
  --background:#0e0b08; --surface:#1a1510; --surface-raised:#241d15;
  --text:#f4efe6; --text-quiet:#b8afa0; --accent:#ffb347; --accent-ink:var(--text);
  --wave-before:#8aa9bd; --wave-after:#ffb347;
  --edge:#2e261c; --edge-strong:#7a6c58;  
  --radius:14px; --radius-small:8px;
  --font-display:'Big Shoulders Display', 'Arial Narrow', sans-serif;
  --font-body:'Public Sans', system-ui, sans-serif;
  --space-1:4px; --space-2:8px; --space-3:16px; --space-4:24px; --space-5:40px; --space-6:64px; --space-7:96px;
}
html{background:var(--background);color:var(--text);font-family:var(--font-body);font-size:17px;line-height:1.6}
body{margin:0}
 
.container{max-width:1200px;margin-inline:auto;padding-inline:clamp(16px,4vw,32px)}
.prose{max-width:72ch;margin-inline:auto}
h1,
  h2,
  h3 {text-wrap:balance;font-family:var(--font-display);font-weight:700;letter-spacing:-0.01em;line-height:1.05}
p,li,figcaption{text-wrap:pretty}
a{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
 
.btn-primary{background:var(--accent);color:#241503;border:0;border-radius:var(--radius-small);min-height:48px;padding:12px 24px;font-weight:700;cursor:pointer;font-family:inherit}
.btn-primary:hover{background:#ffc06a}
.btn-primary:active{background:#e59a2e}
.btn-primary.is-idle { background: var(--accent); color: #5e3f16; cursor: pointer; }
.btn-secondary{background:transparent;color:var(--text);border:2px solid var(--edge-strong);border-radius:var(--radius-small);min-height:48px;padding:12px 24px;cursor:pointer;font-family:inherit;font-weight:700}
.btn-secondary:hover{border-color:var(--accent);color:var(--accent)}
.btn-secondary:active{background:var(--surface-raised)}
.btn-secondary[aria-pressed="true"]{border-color:var(--accent);color:var(--accent);background:var(--surface-raised)}
.btn-choose{background:var(--surface-raised);color:var(--text);border:2px solid var(--edge-strong);border-radius:var(--radius-small);min-height:44px;padding:10px 20px;font-weight:700;cursor:pointer;font-family:inherit}
.btn-choose:hover{border-color:var(--accent);color:var(--accent)}
.btn-choose:active{background:#2e2519}
.tool-card{background:var(--surface);border:1px solid var(--edge);border-radius:var(--radius);padding:var(--space-5)}
.dropzone{border:2px dashed var(--edge-strong);border-radius:var(--radius-small);min-height:200px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--space-3);cursor:pointer}
.dropzone:hover,.dropzone.dragover{border-color:var(--accent);background:var(--surface-raised)}
 
select{appearance:none;background:var(--surface-raised);color:var(--text);border:1px solid var(--edge-strong);border-radius:var(--radius-small);min-height:44px;padding:10px 40px 10px 14px;font-family:inherit;cursor:pointer}
select:hover{border-color:var(--accent)}
select:active{background-color:#2e2519}
input[type=text],input[type=email],input[type=search]{background:var(--surface-raised);color:var(--text);border:1px solid var(--edge-strong);border-radius:var(--radius-small);min-height:44px;padding:10px 14px;font-family:inherit}
input[type=range]{appearance:none;accent-color:var(--accent);width:100%;min-height:44px}
input[type=checkbox]{accent-color:var(--accent);width:20px;height:20px}
.wave{display:block;width:100%;height:56px;border-radius:4px}
table{border-collapse:collapse;width:100%}
th,td{padding:12px 16px;text-align:left;border-bottom:1px solid var(--edge)}
 
 
 
@media (prefers-reduced-motion: reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}
@media (max-width:900px){.tool-card{padding:var(--space-4)}.dropzone{min-height:140px}.row-collapse{display:block}}`;
