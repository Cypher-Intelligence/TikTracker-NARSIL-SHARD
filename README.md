# TikTracker - NARSIL SHARD v1.0.5

TikTracker es un SHARD (modulo independiente) del framework de ciberinteligencia NARSIL, desarrollado por Cypher Intelligence.

Este repositorio libera la version `1.0.5` del SHARD para extraccion OSINT en TikTok desde navegador mediante userscript.

## Archivo incluido

- `TikTracker - NARSIL SHARD-1.0.5.user.js`

## Funcionalidades de la version 1.0.5

- Deteccion de region de perfil usando peticion con User-Agent movil (`GM_xmlhttpRequest`) con fallback.
- Alerta automatica de region al abrir perfiles con ruta `@usuario`.
- Boton `Generar reporte OSINT` en perfiles para exportar un `.txt` con datos de identidad, bio, estadisticas y metadatos del perfil.
- Boton `Extraer publicacion` en URLs de video/foto para exportar un `.txt` con metadatos, estadisticas, `locationCreated` (si existe) y hasta 20 comentarios.
- Scraping masivo contextual en modal de `followers/following` con autoscroll, extraccion por usuario y exportacion a `.xlsx`.

## Requisitos

- Navegador web con acceso a TikTok.
- Gestor de userscripts compatible con `GM_xmlhttpRequest`, `GM_setClipboard` y `GM_download`.
- Conexion a CDN para cargar `xlsx.full.min.js` desde cdnjs.

Recomendacion operativa: usar la extensión Tampermonkey para maxima compatibilidad en escenarios OSINT.

## Instalacion

1. Instala un gestor de userscripts (por ejemplo, Violentmonkey o Tampermonkey).
2. Importa el archivo `TikTracker - NARSIL SHARD-1.0.5.user.js`.
3. Abre TikTok e inicia sesion si necesitas mas contexto de datos visibles.
4. Navega a un perfil, una publicacion o el modal de seguidores/seguidos para usar los botones del SHARD.

## Salidas

- Reporte de perfil: `*_tiktok_profile.txt`
- Reporte de publicacion: `*_post.txt`
- Scraping masivo: `tiktok_scrape_<timestamp>.xlsx`

## Notas tecnicas

- SHARD autocontenido: no depende de otros modulos para ejecutar su flujo.
- Activacion restringida a dominios `tiktok.com`.
- Insercion de UI y deteccion de cambios mediante `MutationObserver`.

## Relacion con NARSIL

TikTracker forma parte del ecosistema de SHARDS del framework NARSIL (Cypher Intelligence). Esta publicacion corresponde a una entrega independiente del modulo.

## Licencia y uso

Consulta `LICENSE.md`.
Uso autorizado: personal y no comercial.
