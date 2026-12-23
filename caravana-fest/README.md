# Caravana Fest

Sitio de Caravana Fest: presentación de la iniciativa, galería de fotos y formulario para contar la historia de
un niño. Las historias son privadas: solo el equipo las lee en `/equipo.html`, con contraseña.

Es independiente de Bingo Hit; vive en este repositorio solo para desplegarse en el mismo servidor.

## Instalar o actualizar en el servidor

Como root, en el servidor donde ya está Bingo Hit:

```
cd /opt/music-bingo && git pull
bash caravana-fest/deploy.sh caravanafest.com
```

El instalador:

- crea `caravana-fest/.env` con la contraseña del panel la primera vez y la muestra al final;
- construye y arranca el contenedor (`caravana-fest-web-1`, puerto local 3020; datos en el volumen `caravana-fest_caravana_data`);
- conecta el proxy nginx `vitalink-tls`, le añade el sitio `caravanafest.conf` (copiando la configuración HTTPS
  de `bingohit.conf`) y lo recarga. Si nginx no valida, retira el sitio nuevo para no afectar a las otras webs.

## Dominio

1. Comprar `caravanafest.com` (por ejemplo en OVH: Web Cloud → Nombres de dominio → Pedir).
2. Agregarlo a Cloudflare (Add a site, plan Free) y cambiar en OVH los servidores DNS por los dos que indique Cloudflare.
3. En Cloudflare, DNS: registros `A` de `caravanafest.com` y `www` a la IP del servidor, con la nube naranja (Proxied).
4. Cloudflare → SSL/TLS: modo **Full** (no "Full (strict)") y "Always Use HTTPS".

## Datos

- `historias.json` y `fotos.json` + carpeta `fotos/` dentro del volumen. Copia de seguridad:
  `docker run --rm -v caravana-fest_caravana_data:/d -v "$PWD":/b alpine tar czf /b/caravana-datos.tgz -C /d .`
- Cambiar la contraseña del panel: editar `caravana-fest/.env` y volver a ejecutar `deploy.sh`.

## Desarrollo

```
node caravana-fest/server.mjs            # http://127.0.0.1:3020 (ADMIN_PASSWORD=... para el panel)
node --test caravana-fest/test/server.test.mjs
```
