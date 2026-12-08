// ── Arxiu bookmark, shared by index.html (Headlines) and voices.html ──
// The "🗂 Save to Arxiu" bookmark runs on any article page with the
// reader's own logged-in session, so subscriber sites send the full
// text, and posts it to the voices web app, which files the PDF.
// It is built from the web-app URL this browser has saved, so it only
// appears in Settings once that URL is there.

function arxiuBookmarkletHref(url) {
  const code = "(function(){var u=" + JSON.stringify(url) + ";" +
    "function g(s){var e=document.querySelector(s);return e&&(e.content||e.textContent)||''}" +
    // Author from JSON-LD structured data — the most reliable source on news sites
    "function ld(){try{var s=document.querySelectorAll('script[type=\"application/ld+json\"]');for(var i=0;i<s.length;i++){try{var j=JSON.parse(s[i].textContent);var arr=Array.isArray(j)?j:(j['@graph']||[j]);for(var k=0;k<arr.length;k++){var au=arr[k]&&arr[k].author;if(au){if(Array.isArray(au))au=au[0];var n=(typeof au=='string')?au:(au&&au.name);if(n&&typeof n=='string'&&n.length>1&&n.indexOf('http')!==0)return n}}}catch(e2){}}}catch(e){}return''}" +
    "function nu(x){return(x&&x.indexOf('http')!==0)?x:''}" +
    "var t=g('meta[property=\"og:title\"]')||document.title;" +
    "var a=ld()||nu(g('meta[name=\"author\"]'))||nu(g('meta[property=\"article:author\"]'))||g('meta[name=\"byl\"]')||'';" +
    "a=(a||prompt('Author for the filename:','')||'Unknown').replace(/^By\\s+/i,'');" +
    "var d=g('meta[property=\"article:published_time\"]');" +
    "var y=(d&&d.slice(0,4))||String(new Date().getFullYear());" +
    "var im=g('meta[property=\"og:image\"]');" +
    "var pb=g('meta[property=\"og:site_name\"]')||location.hostname.replace(/^www\\./,'');" +
    "var art=document.querySelector('article')||document.body;" +
    "var ps=Array.prototype.slice.call(art.querySelectorAll('p,h2,h3,blockquote')).map(function(e){return e.innerText.trim()}).filter(function(x){return x.length>40}).slice(0,400);" +
    "fetch(u,{method:'POST',mode:'no-cors',body:JSON.stringify({title:t,person:a,publication:pb,link:location.href,year:y,image:im,text:ps})})" +
    ".then(function(){alert('Saved to Arxiu \\u2713 ('+a+', '+y+')')})" +
    ".catch(function(){alert('This site blocked the request \\u2014 archive it from the tracker page instead.')})" +
    "})();";
  return 'javascript:' + encodeURIComponent(code);
}

// Shows the draggable bookmark (#arxiu-bookmarklet inside #arxiu-bm-wrap)
// when a web-app URL is saved, and hides it otherwise.
function arxiuRefreshBookmark(url) {
  const wrap = document.getElementById('arxiu-bm-wrap');
  if (!wrap) return;
  if (url) {
    document.getElementById('arxiu-bookmarklet').setAttribute('href', arxiuBookmarkletHref(url));
    wrap.style.display = 'block';
  } else {
    wrap.style.display = 'none';
  }
}
