FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /game
RUN chown pwuser:pwuser /game
USER pwuser
COPY --chown=pwuser:pwuser package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund && node -e "const fs=require('node:fs'); const t=require('@playwright/test'); if(require('@playwright/test/package.json').version!=='1.63.0'||!fs.existsSync(t.chromium.executablePath())) throw Error('Align Playwright and image versions')"
COPY --chown=pwuser:pwuser index.html tsconfig.json vite.config.ts biome.json art.mjs ./
COPY --chown=pwuser:pwuser src/ src/
COPY --chown=pwuser:pwuser tests/e2e/ tests/e2e/
COPY --chown=pwuser:pwuser tools/ tools/
RUN node art.mjs --init && npm run build
ENV SOFTWARE_GPU=1
CMD ["npm","run","check:ci"]
