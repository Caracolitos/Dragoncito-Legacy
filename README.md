# Dragon City Legacy — Android Rebuild

![Portada de Dragon City](https://static.wikia.nocookie.net/dragons/images/5/59/279483-dragon-city-android-front-cover.jpg/revision/latest?cb=20200703123907)

![Versión](https://img.shields.io/badge/versi%C3%B3n-1.0.0-2ea44f)
![Android](https://img.shields.io/badge/Android-7.0%2B-3DDC84)
![Modo](https://img.shields.io/badge/modo-offline-0078D4)

**Dragon City Legacy para Android, con ejecución local y compatibilidad con el cliente Flash original.**

Dragon City Legacy — Android Rebuild es un proyecto dedicado a preservar la experiencia clásica de Dragon City y adaptarla a dispositivos móviles. Combina los recursos originales del juego con una infraestructura de ejecución, compatibilidad y almacenamiento local.

La aplicación funciona sin servidores externos, sin conexión permanente a Internet y sin instalar un reproductor Flash adicional.

## Características

- Menú de inicio adaptado a Android.
- Perfiles independientes con guardado local del progreso.
- Islas, edificios, expansiones, granjas, cría, incubación y misiones.
- Mercado, desafíos, combates y torneos con resolución local.
- Controles táctiles con desplazamiento de cámara y zoom mediante pellizcos.
- Ajustes de idioma, sonido, gráficos y sensibilidad.
- Exportación e importación de partidas en formato JSON.
- Panel de desarrollador y visor SWF integrado.

## Descargas

| Versión | Plataforma | Distribución |
| --- | --- | --- |
| v1.0.0 | Android | [Descargar APK](https://github.com/Caracolitos/Dragoncito-Legacy/releases/download/v1.0.0/Dragon_City_Legacy_v1.0.0.apk) |
| v1.1.1 | Android | [Descargar APK](https://github.com/Caracolitos/Dragoncito-Legacy/releases/download/v1.1.1/Dragon_City_Legacy_v1.1.1.apk) |

Disponible desde la sección [**Releases**](https://github.com/Caracolitos/Dragoncito-Legacy/releases) del repositorio.

Los recursos del juego solicitados: [**Descargar Recursos**](https://github.com/Caracolitos/Dragoncito-Legacy/releases/download/v1.0.0/recursos-swf.zip)

## Instalación

### Requisitos

- Android 7.0 o superior.
- Android System WebView compatible con WebAssembly y WebGL.
- Los archivos SWF y los recursos de Dragon City Legacy descomprimidos.

### Cómo empezar

1. Descarga el APK de la versión 1.0.0 desde **Releases**.
2. Instala la aplicación en tu dispositivo Android.
3. Abre la aplicación y pulsa **Seleccionar carpeta del juego**.
4. Selecciona la carpeta que reúne los SWF y los demás recursos, conservando su estructura original.
5. Crea o selecciona un perfil y pulsa **Jugar**.

## Controles

| Acción | Control |
| --- | --- |
| Seleccionar un elemento | Toque |
| Desplazar la cámara | Arrastrar con un dedo |
| Acercar | Separar dos dedos |
| Alejar | Juntar dos dedos |
| Pausar | Botón de pausa o Atrás |

Puedes ajustar la sensibilidad de la cámara en **Ajustes → Juego**. Los controles originales de zoom también están disponibles.

## Panel de desarrollador

Desde el menú de inicio puedes activar el modo de desarrollador para gestionar tu partida local:

- Modificar los saldos de gemas, oro y comida.
- Ajustar experiencia y niveles de dragones.
- Añadir huevos y edificios compatibles al inventario.
- Desbloquear parcelas y gestionar los tiempos de espera.
- Consultar el historial de ajustes de recursos.
- Crear puntos de restauración y recuperar partidas en perfiles independientes.

## Tecnologías

- **Android SDK y Java** — Aplicación nativa y gestión de archivos.
- **Ruffle y WebAssembly** — Ejecución del cliente Flash.
- **Pyodide y Python** — Procesamiento de datos y lógica local.
- **HTML, CSS y JavaScript** — Interfaz, controles y persistencia.

Las funciones sociales y los servicios oficiales en línea no están disponibles en el modo local. El rendimiento y la compatibilidad pueden variar según el dispositivo.

## Versiones

### Versiones privadas de desarrollo (v0.1.0–v0.23.0)

Las versiones anteriores a la 1.0.0 fueron compilaciones privadas de prueba, utilizadas durante el desarrollo del proyecto. No se distribuyeron públicamente.

| Versiones | Principales avances |
| --- | --- |
| v0.1.0–v0.7.0 | Ejecución de Flash en Android, controles táctiles y almacenamiento local. |
| v0.8.0–v0.15.0 | Compatibilidad con archivos SWF, recursos y motores de ejecución. |
| v0.16.0–v0.17.0 | Primera experiencia jugable, tutorial, isla, cría y guardado. |
| v0.18.0–v0.20.0 | Expansiones, progresión, combates, torneos y panel de desarrollador. |
| v0.21.0–v0.23.0 | Mejoras de crianza, edificios, mercado, misiones y administración de partidas. |

### v1.0.0 — Primera versión pública

La versión 1.0.0 reúne los avances de las etapas anteriores en una aplicación independiente para Android. Es el primer lanzamiento público de Android Rebuild, orientado a recuperar la experiencia clásica de Dragon City sin depender de servidores externos.

**Principales novedades:**

- Menú principal renovado, nuevo icono y configuración inicial simplificada.
- Cámara táctil con zoom mediante pellizcos y sensibilidad configurable.
- Gestión de islas, hábitats, dragones, crianza, incubación y producción de recursos.
- Combates y torneos locales, misiones, desafíos y mercado.
- Mejoras de guardado, recompensas y recuperación de partidas.
- Perfiles independientes, copias JSON y puntos de restauración.
- Panel de desarrollador ampliado con administración de recursos, dragones, edificios y temporizadores.
- Ajustes de sonido, gráficos, idioma y controles.
- Funcionamiento offline, sin necesidad de ejecutar un servidor.

La v1.0.0 constituye la primera distribución pública del proyecto, no una actualización de una versión publicada anteriormente.

## Contribuciones

Las mejoras de compatibilidad, correcciones y optimizaciones son bienvenidas. Para reportar un problema, incluye la versión de la aplicación, modelo del dispositivo, versión de Android, pasos para reproducirlo y, si es posible, el registro de diagnóstico. Evita adjuntar partidas con datos personales.

## Créditos

Dragon City Legacy — Android Rebuild es un proyecto independiente.

- **SocialPoint** — Desarrollo del juego original.
- **Dragon City Legacy** — Proyecto de base.
- **[Ruffle](https://github.com/ruffle-rs/ruffle)** — Emulador Flash.
- **[Pyodide](https://github.com/pyodide/pyodide)** — Entorno Python para WebAssembly.

El código adaptado conserva su aviso MIT y los componentes de terceros sus respectivas licencias. Las marcas y los recursos originales pertenecen a sus titulares.

---

**Preservación de la experiencia clásica de Dragon City en Android.**
