FROM node:24-alpine

# Include postgresql16-client so pg_dump / psql maintenance scripts are available if needed
RUN apk add --no-cache postgresql16-client

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

EXPOSE 8080

CMD ["npm", "start"]
