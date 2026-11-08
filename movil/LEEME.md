# App móvil (Android / iOS)

Todo el proyecto vive en esta misma carpeta: la web (`src/`) y las apps nativas (`movil/android`, `movil/ios`).
Mueve o copia la carpeta completa y funciona.

## Android (Windows, Mac o Linux)
1. Instala Android Studio: https://developer.android.com/studio
2. **Open** -> selecciona `movil/android`.
3. Espera el Gradle sync y pulsa **Run**.
4. Publicar: **Build > Generate Signed Bundle / APK > Android App Bundle (.aab)**.

## iOS (solo Mac)
1. Instala Xcode.
2. Abre `movil/ios/App/App.xcodeproj`.
3. Elige tu equipo de firma y pulsa **Run**.
4. Publicar: **Product > Archive > Distribute App**.

## Si cambias el código web
```
npm install      # solo si cambias de sistema operativo
npm run build
npx cap sync
```

Nombre de la app: «Secretaría Salud» (ya no solo actas). El APK se llama `secretaria-salud-v<versión con guiones>.apk` (2.9 → `secretaria-salud-v2-9.apk`).
ID de la app: `co.gov.secretariasalud.actas` (no se cambia: así las actualizaciones siguen funcionando)

## App para un cliente (sin depender de dónde esté su servidor)
La dirección de la API se mete al construir la app, así funciona igual con Vercel, Hostinger, AWS o un VPS:

    npm run apk -- --api https://actas.cliente.com --name "Secretaría Salud" --id co.gov.cliente.actas

Deja `server/descargas/<id>.apk`. Si la API de ese cliente tiene el archivo en su carpeta `server/descargas`, se baja por internet desde
`https://actas.cliente.com/descargas/<id>.apk` (enlace que puedes mandar o poner en su página). Ese APK se instala directo en el celular.

Para **Play Store / App Store** no sirve ese APK: hay que firmar con la llave del cliente (Android: Build > Generate Signed Bundle, `.aab`; iOS: Xcode > Archive) y subirlo a su cuenta de desarrollador.
La API del cliente debe aceptar la app: ya vienen permitidos `https://localhost` y `capacitor://localhost`.

## Servidor en cualquier lado
`npm run build && npm start` (o `docker build -t actas . && docker run -p 4000:4000 --env-file .env actas`) sirve la web y la API juntas en el puerto 4000.
Variables: `DEV_KEY`, `DATABASE_URL` (Postgres), `ALLOWED_ORIGINS`, `DESCARGAS_DIR` (opcional).

## Firma de publicación (desde la 2.8)
La app se publica SIN depuración y firmada con la llave propia de Civer Soft, que vive FUERA del proyecto:
`%USERPROFILE%\.civersoft\llaves\actas-salud-release.jks` y su `actas-salud-release.properties` (claves).
- `node scripts/build-movil.mjs …` la usa sola (o `--llave <ruta del .properties>` / variable `ACTAS_LLAVE`). `--debug` hace la de pruebas.
- **Guarda una copia de esa carpeta en un lugar seguro.** Si se pierde la llave, ninguna versión nueva se podrá instalar encima de la que tienen las personas (habría que desinstalar e instalar otra vez).
- Nunca la subas al repositorio.
