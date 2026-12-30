FROM node:22-slim
WORKDIR /app
RUN npm i -g pnpm@10.4.1
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
EXPOSE 3000
USER node
CMD ["sh", "-c", "pnpm db:push && pnpm start"]
