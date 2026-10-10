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

ID de la app: `co.gov.secretariasalud.actas`
