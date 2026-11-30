# Evaluación por casos — Trabajo Social, Universidad de Aysén

La aplicación tiene un selector para **TSE013-1 · Trabajo Social y Discapacidad** y **TS1034-1 · Trabajo Social, Pobreza y Exclusión Social**.

Este repositorio público contiene la aplicación de rendición, no el código docente con las pautas. Ambas asignaturas usan el mismo despliegue de Google Apps Script, que se actualiza con el paquete docente privado. No se deben subir las pautas ni ese paquete a este repositorio.

## Estructura del repositorio

- **`app/`** — Aplicación web de la evaluación (HTML/JS puro, sin dependencias externas).
  - `index.html` — Selección de asignatura y casos, autoguardado separado por asignatura, cronómetro, PDF y envío. En ambas asignaturas, al confirmarse el envío en línea se abre automáticamente la descarga del PDF (con el ID de envío en el pie); el estudiante debe subir ese PDF a la plataforma de la universidad, donde se revisa offline.
  - `casos-data.js` — Banco de 10 casos de Discapacidad (generado, no editar a mano).
  - `casos-rsh.js` — Banco de 5 casos RSH del instrumento v3, sin genogramas ni claves de corrección.
  - `assets/` — Logo del Departamento, líneas de tiempo e ilustraciones de contexto.

## Uso rápido

1. Actualizar el proyecto de Apps Script existente con el paquete docente y ejecutar `setup()`. Volver a desplegar **una nueva versión del despliegue existente** para mantener la URL y los datos. No reinstalar las claves de Discapacidad si ya están en uso.
2. Solo si la URL cambia, actualizar `CONFIG.APPS_SCRIPT_URL` en `app/index.html`.
3. Publicar `app/` (por ejemplo, con GitHub Pages) y compartir el mismo enlace para ambas asignaturas. Hasta actualizar el backend, los envíos en línea de TS1034-1 quedan bloqueados; el autoguardado y el PDF siguen disponibles.

## Reglas por asignatura

- **Discapacidad:** 2 de 10 casos, 30 puntos por caso y 60% de exigencia para el 4,0.
- **Pobreza y Exclusión Social:** nivel 1 (2 casos, 70%), nivel 2 (3, 65%), nivel 3 (4, 60%) o nivel 4 (5, 50%). Cada cartola tiene entre 8 y 10 casillas evaluadas; cada caso suma además 15 espacios de lectura y 6 justificaciones. La nota va de 1,0 a 7,0, con interpolación lineal por tramos y 4,0 a partir del porcentaje de exigencia del nivel.

El panel docente separa los envíos, reportes y rúbricas por asignatura. En Pobreza, las justificaciones y los campos que necesitan interpretación se revisan manualmente antes de emitir la nota.

Docente: Esteban Cofré — Universidad de Aysén, 2026.
