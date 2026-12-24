FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/datos
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN npm ci --omit=dev
COPY packages/shared/src packages/shared/src
COPY apps/api/src apps/api/src
RUN mkdir /datos && chown node /datos
USER node
VOLUME /datos
EXPOSE 8080
HEALTHCHECK --interval=30s --start-period=90s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "apps/api/src/main.ts"]
