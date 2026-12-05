const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const express = require('express');
const chalk = require('chalk');

const app = express();
const ports = [4000, 5000, 6000, 7000, 8000];

function startServer(portIndex = 0) {
  if (portIndex >= ports.length) {
    console.log(chalk.red(`[ FATAL ] Semua port penuh. Web Server gagal berjalan.`));
    return;
  }
  
  const port = ports[portIndex];
  const server = app.listen(port, () => {
    app.get('/', (req, res) => {
      res.json({ status: 'true', message: 'Bot Successfully Activated!', author: 'VinzSocket' });
    });
    console.log(chalk.yellow(`\n╭━━━ [ WEB SERVER (MAIN) ] ━━━`));
    console.log(chalk.yellow(`│ Status : Online`));
    console.log(chalk.yellow(`│ Port   : ${port}`));
    console.log(chalk.yellow(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(chalk.yellow(`[ SYSTEM ] Port ${port} terpakai (Settings), beralih ke port selanjutnya...`));
      startServer(portIndex + 1);
    }
  });
}

startServer();

const tmpDir = path.join(__dirname, 'tmp');
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

let isRunning = false;

function startBot() {
  if (isRunning) return;
  isRunning = true;

  const args = [path.join(__dirname, 'Browser.js'), ...process.argv.slice(2)];
  const p = spawn(process.execPath, args, { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });

  p.on('message', (data) => {
    if (data === 'reset') {
        p.kill();
        isRunning = false;
        startBot();
    } else if (data === 'uptime') {
        p.send(process.uptime());
    }
  });

  p.on('exit', (code) => {
    isRunning = false;
    console.log(chalk.red(`\n[ BOT EXITED ] Code: ${code}. Merestart dalam 2 detik...`));
    setTimeout(startBot, 2000); 
  });

  p.on('error', (err) => {
    console.log(chalk.red(`\n[ BOT ERROR ] ${err.message}. Merestart sistem...`));
    p.kill();
    isRunning = false;
    setTimeout(startBot, 2000);
  });
}

const pluginsFolder = path.join(__dirname, "plugins");
let pluginsCount = 0;
if (fs.existsSync(pluginsFolder)) {
  pluginsCount = require('./lib/pluginLoader').walk(pluginsFolder).length; // termasuk semua subfolder tag
}

let baileysVer = 'Unknown';
try {
  baileysVer = require('@vinzsocket/baileys/package.json').version;
} catch (e) {}

const totalRam = (os.totalmem() / 1073741824).toFixed(2);
const freeRam = (os.freemem() / 1073741824).toFixed(2);

console.log(chalk.cyan(`\n╭━━━ [ SYSTEM MONITOR ] ━━━`));
console.log(chalk.cyan(`│ OS      : ${os.type()} ${os.release()} (${os.arch()})`));
console.log(chalk.cyan(`│ RAM     : ${freeRam} GB Free / ${totalRam} GB Total`));
console.log(chalk.cyan(`│ Plugins : ${pluginsCount} Loaded`));
console.log(chalk.cyan(`│ Baileys : v${baileysVer}`));
console.log(chalk.cyan(`╰━━━━━━━━━━━━━━━━━━━━━━━━━━\n`));

startBot();

process.on('unhandledRejection', (reason) => {
  console.log(chalk.red(`[ UNHANDLED REJECTION ] ${reason}`));
});

process.on('uncaughtException', (err) => {
  console.log(chalk.red(`[ UNCAUGHT EXCEPTION ] ${err.message}`));
});