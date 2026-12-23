# Caravana Fest: sitio + formulario de historias + panel del equipo (Node sin dependencias).
FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY public ./public
# Carpeta de datos del usuario sin privilegios: un volumen nuevo hereda este dueño.
RUN mkdir -p /data/fotos && chown -R node:node /data
USER node
ENV PORT=3020 DATA_DIR=/data
EXPOSE 3020
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3020/health || exit 1
CMD ["node", "server.mjs"]
