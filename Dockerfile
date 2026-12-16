# The whole product (public site, golfer app, course log in) is one small server.
FROM node:24-alpine
WORKDIR /srv
COPY app ./app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
VOLUME /data
EXPOSE 8080
CMD ["node", "app/server.mjs"]
