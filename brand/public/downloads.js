/* Stahování mimo Claude: claude.use('downloads') nahrazeno klasickým <a download>. */
window.claude = window.claude || { use: function (n) {
  if (n !== 'downloads') return Promise.reject(new Error('nedostupné'));
  return Promise.resolve({ save: function (o) {
    var u = URL.createObjectURL(o.data), a = document.createElement('a');
    a.href = u; a.download = o.filename; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
    return Promise.resolve();
  } });
} };
