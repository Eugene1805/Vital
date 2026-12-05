# React + TypeScript + Vite

## Perfil integrado de desarrollo

El fixture de validación admite `node fixture.mjs gateway` desde
`_coordination/BACKEND-INTEGRATION-CLOSE-VALIDATION`. Arranca los proveedores
del fixture con su procedimiento reproducible antes de crear Gateway.
El proxy de Vite reenvía `/v1` a Gateway en `127.0.0.1:18388`.

```powershell
npm.cmd ci
$env:VITE_VITAL_INTEGRATED='true'
npm.cmd run dev
```

Para la prueba administrativa integrada, proporcionar por entorno
`VITAL_FIXTURE_ADMIN_EMAIL`, `VITAL_FIXTURE_ADMIN_PASSWORD` y
`VITAL_FIXTURE_TENANT_SLUG`. Usar una clínica activa, comercialmente vigente
y con evidencia de preparación del fixture sintético.

```powershell
npx.cmd playwright install chromium
npx.cmd playwright test e2e/integrated-platform.spec.ts --project=desktop-chromium
```

La prueba inicia sesión, suspende con motivo, reactiva y verifica el estado
tras recargar. El recorrido de pacientes usa `VITAL_FIXTURE_CLINIC_EMAIL`,
`VITAL_FIXTURE_CLINIC_PASSWORD` y el mismo `VITAL_FIXTURE_TENANT_SLUG`.
Ejecutar `npx.cmd playwright test e2e/integrated-patients.spec.ts --project=desktop-chromium`.
La clínica sintética debe tener un especialista activo para probar la asignación.
Para la prueba de agenda, establece además `VITAL_FIXTURE_SPECIALIST_ID`
con el ID del especialista con jornada configurada por el fixture y ejecuta
`npx.cmd playwright test e2e/integrated-agenda.spec.ts --project=desktop-chromium`.
La prueba crea un paciente sintético, programa su primera cita pendiente de
asignación, reprograma, cancela y consulta el historial tras recargar.

Para Agenda con los tres roles y la prueba `integrated-care.spec.ts`, usar
el tenant A del fixture. Proporciona también `VITAL_FIXTURE_SPECIALIST_EMAIL`,
`VITAL_FIXTURE_SPECIALIST_PASSWORD`, `VITAL_FIXTURE_AUXILIARY_ID`,
`VITAL_FIXTURE_AUXILIARY_EMAIL` y `VITAL_FIXTURE_AUXILIARY_PASSWORD`.
La cuenta de especialista debe tener permiso de carga, y debe existir otro
especialista activo con disponibilidad en la misma clínica. Las credenciales
sintéticas quedan en el directorio de ejecución ignorado del fixture.

`integrated-bi.spec.ts` utiliza el SuperAdmin, el administrador de A con
Billing habilitado y el administrador de B con Billing deshabilitado. Para B,
proporciona `VITAL_FIXTURE_NO_BILLING_SLUG`, `VITAL_FIXTURE_NO_BILLING_EMAIL`
y `VITAL_FIXTURE_NO_BILLING_PASSWORD`. El escenario separado de indisponibilidad
requiere `VITAL_FIXTURE_BI_BILLING_DOWN=true` con el contenedor Billing del
fixture local detenido. Restaura el contenedor inmediatamente al terminar.
Ejecuta los grupos con `--workers=1`. Si el Gateway local devuelve 429 por
acumulación de inicios de sesión, deja transcurrir su ventana de un minuto
antes de repetir el grupo.

El recorrido de personal `integrated-staff.spec.ts` usa la cuenta
administrativa sintética de A y requiere cupo disponible. El recorrido de
recetas `integrated-prescription.spec.ts` usa el especialista prescriptor y
los IDs de una atención y su expediente en `VITAL_FIXTURE_RX_ENCOUNTER_ID` y
`VITAL_FIXTURE_RX_RECORD_ID`. Ambas pruebas se ejecutan con la misma
configuración integrada a través de Gateway.

`integrated-billing.spec.ts` usa el tenant A para el flujo de cargos, revisión,
cobro, observación, corrección y confirmación del corte. El segundo escenario usa
el tenant B, con Billing deshabilitado, y añade
`VITAL_FIXTURE_NO_BILLING_SPECIALIST_ID`, `VITAL_FIXTURE_NO_BILLING_SPECIALIST_EMAIL`
y `VITAL_FIXTURE_NO_BILLING_SPECIALIST_PASSWORD`. Ejecuta ambos escenarios en
un grupo separado de personal y recetas para respetar los límites del Gateway.

En Vital, el especialista puede consultar la referencia de atención en su
espacio clínico. El auxiliar la utiliza en «Cargos y cobros». Billing verifica
la atención y el ámbito en el backend. El historial cronológico consulta
Clinical, Documents y Prescription con la sesión del especialista.

Para alta SaaS desde navegador, sigue la sección «Registro desde Vital»
del [procedimiento del fixture](../_coordination/BACKEND-INTEGRATION-CLOSE-VALIDATION/REPRO.md).

Para construir el contenedor integrado, ejecutar `docker build -t vital-local .`.
En la red del fixture, pasar `VITAL_GATEWAY_UPSTREAM=http://gateway:8080` al
contenedor. El servidor escucha en 8080 y reenvía `/v1` sin cambiar la ruta.
La entrada HTTPS se configura fuera de este contenedor en el laboratorio.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```
