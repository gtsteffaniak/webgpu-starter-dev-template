import {chromium} from '@playwright/test'
import {spawn} from 'node:child_process'
const child=spawn(process.execPath,['node_modules/@playwright/mcp/cli.js','--isolated','--headless',...process.env.SOFTWARE_GPU==='1'?['--config','tests/e2e/software.json']:[],'--executable-path',process.env.CHROME||chromium.executablePath()],{stdio:'inherit'})
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal))
child.on('exit',code=>process.exitCode=code??1)
