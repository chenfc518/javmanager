import { BrowserWindow, dialog } from 'electron';

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export default function showLongTextWindow(longText) {
    const win = new BrowserWindow({
        width: 600,
        height: 400,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>长文本</title>
        <style>
          body { 
            font-family: sans-serif; 
            margin: 20px; 
            white-space: pre-wrap; 
            overflow-wrap: break-word;
          }
          #text {
            width: 100%; 
            height: calc(100vh - 40px);
            border: none;
            outline: none;
            resize: none;
            overflow-y: auto;
            color: #000;
            font-size: 14px;
          }
        </style>
      </head>
      <body>
        <textarea id="text" readonly>${escapeHtml(longText)}</textarea>
      </body>
    </html>
  `;
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}