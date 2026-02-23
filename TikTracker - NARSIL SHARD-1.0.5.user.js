// ==UserScript==
// @name         TikTracker - NARSIL SHARD
// @namespace    https://cypherintelligence.github.io/
// @version      1.0.5
// @description  Módulo TikTracker para OSINT en TikTok. Extrae datos de perfiles, publicaciones y seguidores/seguidos de forma independiente.
// @author       Cypher Intelligence
// @match        *://*.tiktok.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @grant        GM_download
// @require      https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js
// @run-at       document-idle
// ==/UserScript==

/*
 * Este script es una versión aislada del módulo TikTracker de la suite
 * NARSIL. Se incluyen todas las utilidades necesarias para su
 * funcionamiento sin dependencia de otros SHARDs. Carga únicamente
 * cuando se visitan dominios de TikTok y expone funciones para
 * generar reportes OSINT de perfiles, publicaciones y listas de
 * seguidores/seguidos.
 */
(function () {
    'use strict';

    ////////////////////////////////////////////////////////////////////////
    // 🔧 UTILIDADES GENERALES
    ////////////////////////////////////////////////////////////////////////
    const Utils = {
        /**
         * Espera a que un selector aparezca en el DOM. Útil para páginas
         * renderizadas dinámicamente. Devuelve una promesa que se resuelve
         * con el primer elemento coincidente o null si expira el timeout.
         * @param {string} selector CSS selector a esperar
         * @param {number} timeout Tiempo máximo en ms
         */
        waitForElement: function (selector, timeout = 10000) {
            return new Promise(resolve => {
                const start = Date.now();
                const timer = setInterval(() => {
                    const el = document.querySelector(selector);
                    if (el || Date.now() - start > timeout) {
                        clearInterval(timer);
                        resolve(el || null);
                    }
                }, 100);
            });
        },
        /**
         * Sanitiza cadenas para nombres de archivo, eliminando caracteres
         * ilegales en sistemas de ficheros.
         * @param {string} str
         */
        sanitizeFileName: function (str) {
            return str ? str.replace(/[\\/:*?"<>|]/g, '_') : 'output';
        },
        /**
         * Convierte una marca de tiempo ISO en un formato legible por el
         * usuario, manejando excepciones de forma segura.
         * @param {string} iso
         */
        formatDateTime: function (iso) {
            try {
                const date = new Date(iso);
                return date.toLocaleString();
            } catch (e) {
                return iso;
            }
        },
        /**
         * Descarga un archivo de texto con los datos proporcionados. Se
         * utiliza como alternativa a GM_download cuando no está disponible.
         * @param {string} filename nombre del archivo
         * @param {string} text contenido
         */
        downloadText: function (filename, text) {
            const blob = new Blob([text], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        },
        /**
         * Copia texto al portapapeles de forma segura utilizando GM_setClipboard
         * si está disponible, y en su defecto navigator.clipboard.
         * @param {string} text
         */
        copyToClipboard: function (text) {
            if (typeof GM_setClipboard === 'function') {
                GM_setClipboard(text);
            } else if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).catch(() => {});
            }
        }
    };

    ////////////////////////////////////////////////////////////////////////
    // 🐯 SHARD: TikTracker (TikTok)
    // Proporciona extracción de datos de perfiles y publicaciones,
    // así como scraping masivo de seguidores/seguidos. Módulo aislado.
    ////////////////////////////////////////////////////////////////////////
    const TikTracker = (() => {
        // UA móvil para evitar restricciones regionales
        const MOBILE_USER_AGENT =
            'Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_40.6.0 BytedanceWebview/d8a21c6';

        // ⬇️ NUEVO: localizador robusto del contenedor del listado (modal)
        function findFollowListContainer() {
            const portal = document.querySelector('#tux-portal-container');
            if (!portal) return null;

            // selector robusto contra clases ofuscadas
            let box = portal.querySelector('[class*="DivUserListContainer"]');
            if (box) return box;

            // fallback por estructura: el div con más enlaces a /@
            const candidates = Array.from(portal.querySelectorAll('div,section,ul'))
                .filter(n => n.querySelector('a[href^="/@"]'));
            return candidates.sort((a, b) =>
                (b.querySelectorAll('a[href^="/@"]').length || 0) -
                (a.querySelectorAll('a[href^="/@"]').length || 0)
            )[0] || null;
        }

        /**
         * Obtiene la región de un usuario usando el User-Agent móvil. En
         * Chrome/Chromium el encabezado User-Agent no puede modificarse
         * mediante `fetch`, lo que provoca un fallo silencioso. Para evitar
         * esta restricción utilizamos `GM_xmlhttpRequest`, que permite
         * realizar solicitudes cross-origin y sobrescribir encabezados.
         * Si `GM_xmlhttpRequest` no está disponible, se hace un intento
         * de recuperación con `fetch` pero sin modificar el UA, lo que
         * probablemente devuelva la cadena vacía.
         * @param {string} username
         * @returns {Promise<string>} La región del perfil o cadena vacía.
         */
        async function obtenerRegionMovil(username) {
            return new Promise(resolve => {
                const gmRequest = (typeof GM_xmlhttpRequest === 'function')
                    ? GM_xmlhttpRequest
                    : (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function'
                        ? GM.xmlHttpRequest
                        : null);
                if (gmRequest) {
                    try {
                        gmRequest({
                            method: 'GET',
                            url: `https://www.tiktok.com/@${username}`,
                            headers: { 'User-Agent': MOBILE_USER_AGENT },
                            onload: function (response) {
                                try {
                                    const html = response.responseText;
                                    const base = html.indexOf(`"uniqueId":"${username}"`);
                                    const bloque = html.slice(Math.max(0, base - 2000), base + 6000);
                                    const match = bloque.match(/"region":"(.*?)"/);
                                    resolve(match ? match[1] : '');
                                } catch (err) {
                                    console.warn('[TikTracker] Error al procesar respuesta GM_xmlhttpRequest:', err);
                                    resolve('');
                                }
                            },
                            onerror: function () { resolve(''); }
                        });
                    } catch (err) {
                        console.warn('[TikTracker] Error en GM_xmlhttpRequest:', err);
                        resolve('');
                    }
                } else {
                    fetch(`https://www.tiktok.com/@${username}`, { credentials: 'omit' })
                        .then(res => res.text())
                        .then(html => {
                            const base = html.indexOf(`"uniqueId":"${username}"`);
                            const bloque = html.slice(Math.max(0, base - 2000), base + 6000);
                            const match = bloque.match(/"region":"(.*?)"/);
                            resolve(match ? match[1] : '');
                        })
                        .catch(e => {
                            console.warn('[TikTracker] Error al obtener región (fallback):', e);
                            resolve('');
                        });
                }
            });
        }

        /**
         * Alerta de región al cargar un perfil
         */
        window.addEventListener('load', async () => {
            const ruta = window.location.pathname;
            const esPerfilDirecto = /^\/@[^/]+\/?$/.test(ruta); // solo /@usuario o /@usuario/
            if (esPerfilDirecto) {
                const username = ruta.split('/')[1]?.replace('@', '').split('?')[0];
                const region = await obtenerRegionMovil(username);
                if (region) alert('🌍 Región detectada: ' + region);
            }
        });

        /**
         * Genera un reporte de un perfil TikTok y lo guarda como .txt
         * @param {string} username
         */
        async function generarReporte(username) {
            const data = [`👤 Nombre de usuario: @${username}`];
            const res = await fetch(`https://www.tiktok.com/@${username}`, { credentials: 'include' });
            const html = await res.text();
            const bloque = html.slice(Math.max(0, html.indexOf(`"uniqueId":"${username}"`) - 4000));
            const get = regex => (bloque.match(regex) || [])[1] || '';

            const nameElement = document.querySelector('[data-e2e="user-title"]');
            if (nameElement) data.push('📛 Nombre real: ' + nameElement.innerText.trim());
            const bioElement = document.querySelector('[data-e2e="user-bio"]');
            if (bioElement) data.push('📝 Bio: ' + bioElement.innerText.trim());
            const linkElement = document.querySelector('a[data-e2e="user-link"]');
            if (linkElement) data.push('🔗 Enlace externo: ' + linkElement.href);
            const avatarElement = document.querySelector('[data-e2e="user-avatar"]');
            if (avatarElement?.src) data.push('🖼️ Imagen de perfil: ' + avatarElement.src);

            const stats = document.querySelectorAll('[data-e2e^="followers-count"], [data-e2e^="following-count"], [data-e2e^="likes-count"]');
            stats.forEach(stat => {
                const label = stat.getAttribute('data-e2e');
                const value = stat.innerText.trim();
                if (label.includes('followers')) data.push('👥 Seguidores: ' + value);
                if (label.includes('following')) data.push('➡️ Siguiendo: ' + value);
                if (label.includes('likes')) data.push('❤️ Me gusta: ' + value);
            });

            const emailMatches = html.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
            if (emailMatches) data.push('📧 Correos: ' + [...new Set(emailMatches)].join(', '));

            const region = await obtenerRegionMovil(username);
            if (region) data.push('📍 Región del perfil: ' + region);
            const language = get(/"language":"(.*?)"/);
            if (language) data.push('🗣️ Idioma del perfil: ' + language);
            const verified = get(/"verified":(true|false)/);
            if (verified) data.push('✔️ Verificado: ' + verified);
            const uid = get(/"id":"(\d{6,})"/);
            if (uid) data.push('🆔 ID interno TikTok: ' + uid);
            const createdTime = get(/"createTime":(\d{10})/);
            if (createdTime) data.push('📅 Fecha de creación: ' + new Date(+createdTime * 1000).toLocaleDateString());
            const nickModify = get(/"nickNameModifyTime":(\d{10})/);
            if (nickModify) data.push('🔄 Cambio de nick: ' + new Date(+nickModify * 1000).toLocaleDateString());

            Utils.downloadText(`${username}_tiktok_profile.txt`, data.join('\n'));
        }

        /**
         * Extrae los detalles de la publicación actual y los descarga como .txt
         */
        async function extraerPublicacion() {
            const data = [];
            const url = window.location.href;
            const username = url.split('/@')[1]?.split('/')[0];
            const videoId = url.match(/\/(video|photo)\/(\d+)/)?.[2];
            data.push(`📹 Publicación ID: ${videoId}`);
            data.push(`👤 Usuario: @${username}`);
            data.push(`🔗 URL: ${url}`);

            const desc = document.querySelector('[data-e2e="browse-video-desc"]')?.innerText?.trim();
            if (desc) data.push(`📝 Descripción: ${desc}`);
            const music = document.querySelector('[data-e2e="browse-music-info"]')?.innerText?.trim();
            if (music) data.push(`🎵 Música: ${music}`);

            const stats = document.querySelectorAll('[data-e2e="like-count"], [data-e2e="comment-count"], [data-e2e="share-count"]');
            stats.forEach(stat => {
                const label = stat.getAttribute('data-e2e');
                const value = stat.innerText.trim();
                if (label.includes('like')) data.push(`❤️ Me gusta: ${value}`);
                if (label.includes('comment')) data.push(`💬 Comentarios: ${value}`);
                if (label.includes('share')) data.push(`🔁 Compartidos: ${value}`);
            });

            // Intenta leer fecha de publicación visible y formatearla (puede variar según idioma)
            const fechaVisible = document.querySelector('[data-e2e="browser-nickname"] span:last-child')?.innerText?.trim();
            if (fechaVisible) {
                const partes = fechaVisible.split('-');
                let fechaFormateada = fechaVisible;
                if (partes.length === 2) {
                    const mes = partes[0].padStart(2, '0');
                    const dia = partes[1].padStart(2, '0');
                    const anio = new Date().getFullYear();
                    fechaFormateada = `${dia}-${mes}-${anio}`;
                } else if (partes.length === 3) {
                    const anio = partes[0];
                    const mes = partes[1].padStart(2, '0');
                    const dia = partes[2].padStart(2, '0');
                    fechaFormateada = `${dia}-${mes}-${anio}`;
                }
                data.push(`📆 Fecha de publicación: ${fechaFormateada}`);
            }

            const res = await fetch(url, { credentials: 'include' });
            const html = await res.text();
            const bloque = html.slice(Math.max(0, html.indexOf(videoId) - 4000));
            const get = regex => (bloque.match(regex) || [])[1] || '';
            const ubicacion = get(/locationCreated":"([^"]*)"/);
            if (ubicacion) data.push(`📍 Ubicación de la publicación: ${ubicacion}`);

            // Extrae comentarios (limitado a los primeros 20)
            try {
                const comentarios = await fetch(`https://www.tiktok.com/api/comment/list/?aid=1988&count=20&cursor=0&aweme_id=${videoId}`, {
                    headers: { accept: 'application/json' },
                    credentials: 'include'
                }).then(r => r.json());
                if (comentarios?.comments?.length) {
                    data.push('\n🗣️ Comentarios destacados:');
                    comentarios.comments.forEach(c => {
                        const user = c.user?.nickname || c.user?.uniqueId || 'usuario_desconocido';
                        const txt = c.text || '';
                        data.push(`- @${user}: ${txt}`);
                    });
                } else {
                    data.push('\n🗣️ No se pudieron recuperar comentarios.');
                }
            } catch (e) {
                data.push('\n🗣️ No se pudieron recuperar comentarios.');
            }

            Utils.downloadText(`${videoId}_post.txt`, data.join('\n'));
        }

        /**
         * Inicia el scraping masivo de seguidores/seguidos. Desplaza
         * automáticamente la lista de usuarios y exporta a XLSX.
         * ⬇️ Ajustado: botón sólo cuando hay modal, se inyecta en #tux-portal-container.
         */
        async function iniciarScrapingMasivo() {
            if (document.getElementById('falcon-scraper-btn')) return;

            const portal = document.querySelector('#tux-portal-container') || document.body;
            let scraping = false;
            let stopRequested = false;

            const btn = document.createElement('button');
            btn.id = 'falcon-scraper-btn';
            btn.innerText = '🦅 Iniciar scraping';
            Object.assign(btn.style, {
                position: 'fixed',
                top: '20px',
                right: '20px',
                zIndex: 2147483647, // por encima del overlay del modal
                backgroundColor: '#ff0050',
                color: '#fff',
                padding: '10px 16px',
                border: 'none',
                borderRadius: '10px',
                fontSize: '14px',
                cursor: 'pointer',
                boxShadow: '0 6px 16px rgba(0,0,0,.2)'
            });

            btn.onclick = async () => {
                const contenedor = findFollowListContainer();
                if (!contenedor) {
                    alert('❌ No encuentro la lista de seguidores/seguidos.\nAbre el modal y vuelve a pulsar.');
                    return;
                }

                if (scraping) {
                    stopRequested = true;
                    btn.innerText = '🛑 Deteniendo...';
                    return;
                }
                scraping = true;
                btn.innerText = '⏳ Procesando...';

                await scrollHastaElFinal();

                const items = contenedor.querySelectorAll('a[href^="/@"]');
                const usuarios = [...new Set(Array.from(items)
                    .map(a => a.href.split('/@')[1]?.split('?')[0])
                    .filter(Boolean))];

                const resultados = [['ID', 'Nickname', 'Username', 'Perfil URL', 'Region', 'Language', 'Create Time', 'Nick Modify Time']];

                for (const user of usuarios) {
                    if (stopRequested) break;
                    const datos = await extraerDatosUsuario(user);
                    if (datos) resultados.push(datos);
                    btn.innerText = `🟡 ${resultados.length - 1}/${usuarios.length}`;
                    await new Promise(r => setTimeout(r, 2000));
                }

                descargarXLSX(resultados);
                btn.innerText = stopRequested ? '🟡 Detenido' : '✅ Completado';
                scraping = false;
                stopRequested = false;
            };

            // ⬇️ INYECTAR dentro del portal para que quede por encima del overlay
            portal.appendChild(btn);
        }

        /**
         * Desplaza la lista de usuarios hasta que no carguen más resultados.
         * ⬇️ Usamos el contenedor detectado dinámicamente.
         */
        async function scrollHastaElFinal() {
            const contenedor = findFollowListContainer();
            if (!contenedor) return;

            let previousCount = 0;
            let attempts = 0;
            while (attempts < 10) {
                contenedor.scrollBy(0, Math.max(800, contenedor.clientHeight));
                // también un scroll global por si hay escucha en window
                window.scrollBy(0, 400);
                await new Promise(r => setTimeout(r, 1500));

                const actualCount = contenedor.querySelectorAll('a[href^="/@"]').length;
                if (actualCount === previousCount) {
                    attempts++;
                } else {
                    attempts = 0;
                    previousCount = actualCount;
                }
            }
        }

        /**
         * Extrae datos básicos de un usuario TikTok a partir de su username.
         * @param {string} user
         */
        async function extraerDatosUsuario(user) {
            try {
                const res = await fetch(`https://www.tiktok.com/@${user}`, { credentials: 'include' });
                const html = await res.text();
                const bloque = html.slice(Math.max(0, html.indexOf(`"uniqueId":"${user}"`) - 4000));
                const get = regex => (bloque.match(regex) || [])[1] || '';
                const region = await obtenerRegionMovil(user);
                const id = (html.match(/"id":"(\d{6,})"/) || [])[1] || '';
                if (!id || !user) return null;
                return [
                    id,
                    get(/"nickname":"(.*?)"/),
                    user,
                    `https://www.tiktok.com/@${user}`,
                    region,
                    get(/"language":"(.*?)"/),
                    parseFecha(get(/"createTime":(\d+)/)),
                    parseFecha(get(/"nickNameModifyTime":(\d+)/))
                ];
            } catch (e) {
                return null;
            }
        }

        /**
         * Convierte un timestamp en formato legible (YYYY-MM-DD HH:mm)
         */
        function parseFecha(ts) {
            if (!ts) return '';
            const d = new Date(+ts * 1000);
            const y = d.getFullYear();
            const m = (d.getMonth() + 1).toString().padStart(2, '0');
            const day = d.getDate().toString().padStart(2, '0');
            const hh = d.getHours().toString().padStart(2, '0');
            const mm = d.getMinutes().toString().padStart(2, '0');
            return `${y}-${m}-${day} ${hh}:${mm}`;
        }

        /**
         * Descarga un array de arrays como XLSX usando XLSX.js
         * @param {Array[]} data
         */
        function descargarXLSX(data) {
            const wb = XLSX.utils.book_new();
            const ws = XLSX.utils.aoa_to_sheet(data);
            ws['!cols'] = Array(data[0].length).fill({ wch: 20 });
            XLSX.utils.book_append_sheet(wb, ws, 'TikTokData');
            const filename = `tiktok_scrape_${Date.now()}.xlsx`;
            XLSX.writeFile(wb, filename);
        }

        /**
         * Inserta botones según el tipo de página visitada en TikTok.
         * ⬇️ Ajuste del observer: crea el botón sólo si hay modal; lo elimina si se cierra.
         */
        function init() {
            // Sólo actúa en dominios TikTok
            if (!/tiktok\.com$/.test(location.hostname) && !/\.tiktok\.com$/.test(location.hostname)) return;

            const path = window.location.pathname;

            // Si estamos en un perfil (@usuario)
            if (/^\/@[^\/]+\/?$/.test(path)) {
                const username = path.split('/')[1]?.replace('@', '').split('?')[0];
                // Espera a que cargue el título para insertar el botón de reporte
                Utils.waitForElement('[data-e2e="user-title"]').then(el => {
                    if (!el || document.getElementById('osintBtn')) return;
                    const btn = document.createElement('button');
                    btn.id = 'osintBtn';
                    btn.innerText = '🦅 Generar reporte OSINT';
                    btn.style.cssText = 'margin-left: 10px; padding: 4px 10px; background: #000; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-size: 12px;';
                    btn.onclick = () => generarReporte(username);
                    const insertPoint = document.querySelector('[data-e2e="user-title"]');
                    if (insertPoint && insertPoint.parentNode) insertPoint.parentNode.appendChild(btn);
                });
            }

            // Si estamos en una publicación /@usuario/(video|photo)/ID
            if (/\/(?:@[^\/]+\/)?(video|photo)\/[0-9]+/.test(path)) {
                Utils.waitForElement('a[href^="/@"] span').then(() => {
                    if (document.getElementById('post-osint-btn')) return;
                    const btn = document.createElement('button');
                    btn.id = 'post-osint-btn';
                    btn.innerText = '🦅 Extraer publicación';
                    btn.style.cssText = 'margin-left: 10px; padding: 4px 10px; background: #000; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-size: 12px;';
                    const userLinks = [...document.querySelectorAll('a[href^="/@"]')];
                    const nameAnchor = userLinks.find(a => a.querySelector('span'));
                    const target = nameAnchor?.parentElement;
                    if (target) {
                        target.appendChild(btn);
                        btn.onclick = extraerPublicacion;
                    }
                });
            }

            // Lista de seguidores/seguidos (modal) → botón de scraping contextual
            const observer = new MutationObserver(() => {
                const cont = findFollowListContainer();
                const btn = document.getElementById('falcon-scraper-btn');
                if (cont && !btn) iniciarScrapingMasivo();   // crear cuando se abre
                if (!cont && btn) btn.remove();              // quitar cuando se cierra
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }

        return { init };
    })();

    ////////////////////////////////////////////////////////////////////////
    // 🎬 INICIALIZACIÓN PARA TIKTOK
    ////////////////////////////////////////////////////////////////////////
    function initTikTracker() {
        TikTracker.init();
    }
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        initTikTracker();
    } else {
        document.addEventListener('DOMContentLoaded', initTikTracker);
    }
})();