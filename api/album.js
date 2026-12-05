// Lê uma pasta pública do Google Drive ("Qualquer pessoa com o link").
//
//   /api/album?id=ID_DA_PASTA
//     -> { photos:  [{ id, name, thumb }],                    fotos que estão direto na pasta
//          folders: [{ id, name, count, cover }] }            subpastas (uma por culto)
//
// A página "Fotos dos Cultos" chama primeiro a pasta do mês (para descobrir os
// cultos) e depois a pasta de cada culto (para listar as fotos). Se algo falhar
// aqui, a página mostra a pasta do Drive incorporada no lugar.

const ID_PATTERN = /^[A-Za-z0-9_-]{10,80}$/;

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function readFolder(id) {
  const response = await fetch('https://drive.google.com/embeddedfolderview?id=' + id + '&hl=pt-BR', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; site-gallery)' },
  });
  if (!response.ok) throw new Error('Drive respondeu ' + response.status);
  const html = await response.text();

  const photos = [];
  const folders = [];
  for (const entry of html.split('class="flip-entry"').slice(1)) {
    const entryId = (entry.match(/id="entry-([A-Za-z0-9_-]+)"/) || [])[1];
    if (!entryId) continue;
    const name = decodeEntities((entry.match(/flip-entry-title">([^<]*)</) || [])[1] || '');

    if (entry.includes('/drive/folders/' + entryId)) {
      folders.push({ id: entryId, name });
      continue;
    }

    const isImage = /type\/image\//.test(entry) || /\.(jpe?g|png|webp|heic|gif)$/i.test(name);
    if (!isImage) continue;
    const thumb = (entry.match(/flip-entry-thumb"><img src="([^"]+)"/) || [])[1];
    photos.push({ id: entryId, name, thumb: thumb ? decodeEntities(thumb).replace(/=s\d+$/, '') : null });
  }

  const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
  photos.sort(byName);
  folders.sort(byName);
  return { photos, folders };
}

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!ID_PATTERN.test(id)) {
    res.status(400).json({ error: 'id inválido' });
    return;
  }

  try {
    const { photos, folders } = await readFolder(id);

    // Para cada subpasta (culto), descobre a quantidade de fotos e a capa
    const detailed = await Promise.all(
      folders.slice(0, 40).map(async folder => {
        try {
          const inner = await readFolder(folder.id);
          return { ...folder, count: inner.photos.length, cover: inner.photos[0] || null };
        } catch (error) {
          return { ...folder, count: null, cover: null };
        }
      })
    );

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ photos, folders: detailed });
  } catch (error) {
    res.status(502).json({ error: 'Não foi possível ler a pasta do Drive' });
  }
};
