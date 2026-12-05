// Lista as fotos de uma pasta pública do Google Drive ("Qualquer pessoa com o link").
// Uso: /api/album?id=ID_DA_PASTA  ->  { photos: [{ id, name, thumb }] }
// A página de fotos usa esta lista para montar a galeria; se algo falhar aqui,
// a página mostra a pasta do Drive incorporada no lugar.
module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) {
    res.status(400).json({ error: 'id inválido' });
    return;
  }

  try {
    const response = await fetch('https://drive.google.com/embeddedfolderview?id=' + id + '&hl=pt-BR', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; site-gallery)' },
    });
    if (!response.ok) throw new Error('Drive respondeu ' + response.status);
    const html = await response.text();

    const photos = [];
    const entries = html.split('class="flip-entry"').slice(1);
    for (const entry of entries) {
      const fileId = (entry.match(/id="entry-([A-Za-z0-9_-]+)"/) || [])[1];
      const thumb = (entry.match(/flip-entry-thumb"><img src="([^"]+)"/) || [])[1];
      const name = (entry.match(/flip-entry-title">([^<]*)</) || [])[1] || '';
      const isImage = /type\/image\//.test(entry) || /\.(jpe?g|png|webp|heic|gif)$/i.test(name);
      if (!fileId || !isImage) continue;
      photos.push({
        id: fileId,
        name,
        thumb: thumb ? thumb.replace(/&amp;/g, '&').replace(/=s\d+$/, '') : null,
      });
    }
    photos.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ photos });
  } catch (error) {
    res.status(502).json({ error: 'Não foi possível ler a pasta do Drive' });
  }
};
