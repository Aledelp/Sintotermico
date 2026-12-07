# Sintotérmico: app para iPhone

Proyecto Capacitor 7 listo para abrir en Xcode. Reutiliza la gráfica sintotérmica (mismas reglas del curso) como app nativa:

- Funciona sin conexión. Todo se guarda solo en el iPhone (no se envía a ningún servidor ni a iCloud).
- Tres pestañas: Hoy (estado del día + registro), Gráfica (ciclo + historial) y Ajustes.
- Recordatorios diarios: temperatura por la mañana y moco por la noche (notificaciones locales).
- Exportar e importar copia (.json), compatible con la copia que se descarga de la versión web.
- Aviso inicial de que no es un producto sanitario (lo pide Apple para apps de salud, pauta 1.4.1).
- Solo iPhone (no iPad), en español, sin rastreo y con manifiesto de privacidad incluido.

## Estructura

```
src/            código fuente (index.html, styles.css, app.js, rules.js = reglas del método)
www/            versión compilada que se mete en la app (se regenera con npm run build)
ios/            proyecto Xcode (Swift Package Manager, sin CocoaPods)
store/          textos para la ficha de App Store, política de privacidad y capturas
resources/      icono 1024×1024
codemagic.yaml  compilación en la nube, si no tienes Mac
```

## Lo que necesitas

1. **Cuenta del Apple Developer Program** (99 USD al año): https://developer.apple.com/programs/
   Como persona física o como organización. Si es como persona, tu nombre aparece como vendedor en la App Store.
2. **Un Mac con Xcode 16 o posterior** (gratis en la Mac App Store) y Node.js 20 o posterior.
   Si no tienes Mac, ver «Sin Mac» más abajo.

## Paso a paso con Mac

1. Descomprime el proyecto y, en la Terminal, dentro de la carpeta:
   ```
   npm install
   npm run build
   npx cap sync ios
   npx cap open ios
   ```
2. **Identificador de la app.** El proyecto usa `es.sintotermico.grafica`. Tiene que ser único en todo Apple; cámbialo por uno tuyo (por ejemplo `com.tunombre.sintotermico`) en dos sitios:
   - `capacitor.config.json` → `appId`
   - Xcode → target **App** → **Signing & Capabilities** → **Bundle Identifier**
3. En **Signing & Capabilities** marca **Automatically manage signing** y elige tu **Team** (tu cuenta de desarrollador).
4. **Probarla en tu iPhone:** conéctalo por cable, actívale el Modo desarrollador (Ajustes > Privacidad y seguridad), elígelo arriba en Xcode y pulsa ▶︎.
5. **Subirla a App Store Connect:** en Xcode, elige «Any iOS Device (arm64)», luego **Product > Archive** y, en la ventana que se abre, **Distribute App > App Store Connect > Upload**.
6. En https://appstoreconnect.apple.com crea la app (**Apps > + > Nueva app**) con el mismo Bundle ID. El archivo subido aparece en la pestaña **TestFlight** en unos minutos.

Cada vez que cambies algo en `src/`: `npm run build && npx cap sync ios`, sube el número de compilación (Build) en Xcode y vuelve a archivar.

## Dos formas de distribuirla

**A. Solo para ti o pocas personas: TestFlight (prueba interna).**
Añade a cada persona como usuaria de App Store Connect (hasta 100) y en TestFlight como «probador interno». Instalan la app TestFlight y desde ahí la tuya. No pasa la revisión de Apple. Cada compilación caduca a los 90 días: hay que subir una nueva antes (los datos se conservan al actualizar).

**B. Pública en la App Store.** Pasa la revisión de Apple (normalmente 1–3 días). En App Store Connect hay que completar:
- Ficha: nombre, subtítulo, descripción, palabras clave y capturas → textos listos en `store/ficha-app-store.md` y capturas en `store/capturas/` (tamaño iPhone 6,9").
- **URL de la política de privacidad** → `store/privacidad.html`, que hay que publicar en alguna web (por ejemplo GitHub Pages).
- Privacidad de la app: «No se recopilan datos».
- Categoría: Salud y forma física. Clasificación por edad: cuestionario de App Store Connect.
- **Declaración de producto sanitario regulado** (obligatoria en la UE, Reino Unido y EE. UU. para apps de la categoría Salud). Lee el apartado siguiente antes de responderla.

## Antes de publicarla en abierto: aspecto regulatorio

- En la UE, el software cuya finalidad es la anticoncepción puede considerarse **producto sanitario** (Reglamento 2017/745, MDR). Las apps de anticoncepción por conocimiento de la fertilidad que se comercializan como tales (Natural Cycles, Ovy) tienen marcado CE como clase IIb, con algoritmos validados y organismo notificado. En Suiza un tribunal confirmó que una app de seguimiento de la fertilidad era producto sanitario.
- Esta app, tal como está, da indicaciones del tipo «fase infértil» y orienta las relaciones para posponer embarazo. Publicada en abierto, podría encajar en esa definición. Lo decisivo es la **finalidad prevista** que declares (ficha, textos de la app, publicidad).
- Opciones razonables: (1) distribuirla solo por TestFlight a usuarias formadas por su monitora; (2) publicarla como **cuaderno de registro** para personas que ya siguen un curso, sin presentarla como método anticonceptivo; (3) si se quiere ofrecer como anticonceptivo al público, pasar por la certificación MDR.
- Esto no es asesoramiento jurídico: conviene revisarlo con alguien especializado en regulación de productos sanitarios antes de la opción 2 o 3.

## Sin Mac: Codemagic

`codemagic.yaml` compila y sube la app desde la nube (https://codemagic.io, tiene plan gratuito):
1. Sube este proyecto a un repositorio de GitHub (sin `node_modules`).
2. En Codemagic, añade el repositorio.
3. En **Teams > Integrations > Developer Portal**, conecta una clave de la API de App Store Connect (se crea en App Store Connect > Usuarios y acceso > Integraciones). Ponle de nombre `asc_key` o cambia el nombre en el yaml.
4. Cambia `bundle_identifier` en el yaml por tu Bundle ID y lanza el flujo `ios-testflight`. La firma se gestiona sola y el resultado aparece en TestFlight.

## Datos y copias

- Los datos viven en el almacenamiento de la app (Preferences de Capacitor). Se conservan al actualizar; se borran si se desinstala la app.
- Desde **Ajustes > Exportar copia** se genera un .json que se puede guardar en Archivos o enviar. **Importar copia** lo recupera, también en otro iPhone.
- Para pasar los datos desde la gráfica web: allí, «Descargar copia (.json)»; aquí, «Importar copia».
