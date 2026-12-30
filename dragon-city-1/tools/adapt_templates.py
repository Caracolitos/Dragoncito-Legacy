"""Integrate the two existing desktop extras into the mobile menu."""
from pathlib import Path
import re
app=Path(__file__).resolve().parents[1]/'app/legacy'
for page in ['minigames','market']:
    f=app/(page+'.html')
    s=f.read_text()
    if 'src="extras.js"' in s: continue
    s=re.sub(r"\s*@import url\(.*?\);","",s)
    s=s.replace('<head>',"""<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; connect-src 'none'; base-uri 'none'">
    <script src="extras.js"></script>""")
    if page=='minigames':
        s=s.replace('</head>',"""<style>
        body {height:auto;overflow:auto;font-family:system-ui,sans-serif}
        header,.tabs,.coming-soon-grid,.game-name{display:none!important}
        .content{height:auto;max-width:900px;padding:10px 18px;margin:auto}
        .game-card{padding:16px 20px}
        .game-header{margin:0 0 8px;justify-content:center}
        .game-desc{font:14px system-ui;text-align:center}
        .attempts-panel{padding:5px 12px;margin:0 0 8px;justify-content:space-between;gap:12px}
        .refill-info{display:flex;align-items:center;gap:10px}
        #trackWrapper,#startBtn{touch-action:manipulation;user-select:none}
        #trackInstruction{margin:5px 0}
        .speed-row{margin:6px 0}
        #startBtn{font:700 15px system-ui;padding:10px}
        #resultPanel{margin:7px 0 0!important;padding:7px 0!important}
        .result-emoji,.result-msg{display:none}
        .result-title,.result-gems,.result-total{display:inline;margin:0 7px;font:700 15px system-ui}
        @media(max-height:350px){
          .content{padding:4px 12px}.game-header,.speed-row,.refill-label{display:none}
          .game-card{padding:6px 16px}.attempts-panel{margin-bottom:4px}
          #trackWrapper{height:46px}.zone-labels{margin:2px 0 6px}
          #trackInstruction{margin:1px 0 3px}
        }
    </style></head>""")
        s=s.replace('function loop() {\n        markerPos += markerDir * currentSpeed;',"""var lastTick;
    function loop(ts) {
        var step=Math.min(50, Math.max(0,ts-lastTick));
        lastTick=ts;
        markerPos += markerDir * currentSpeed * step * 0.06;""")
        s=s.replace('        loop();','        lastTick=performance.now(); loop(lastTick);')
        s=s.replace("showResult(zone, gems, d.status === 'ok' ? d.new_cash : null);","if(d.status!=='ok')throw new Error(); showResult(zone,gems,d.new_cash);")
        s=s.replace("showResult(zone, gems, null);","setInstruction('No se pudo guardar la recompensa.');")
    else:
        s=s.replace('</head>',"""<style>
        body{padding:8px 16px 18px}.top-bar{margin:0 auto 10px;align-items:center}
        .side-pills{flex-direction:row!important;gap:6px;align-items:center!important}
        .header,.footer,.divider{display:none}.info-pill{padding:6px 10px;gap:4px}
        .market-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px}
        .offer-card{margin:0!important;min-width:0;padding:10px;width:auto}
        .offer-img-wrap{height:80px}.offer-img-wrap img{max-height:76px}
        .offer-title{font-size:14px}.redeem-btn{min-height:39px;touch-action:manipulation}
    </style></head>""")
        s=s.replace("""<div class="offer-title">' + offerTitle(offer) + '</div>""",'<div class="offer-title"></div>')
        s=s.replace("""<img src="' + offerImage(offer) + '" alt="">""",'<img alt="">')
        s=s.replace("""onclick="redeem(' + offer.id + ')" ""","")
        s=s.replace('grid.appendChild(card);',"""card.querySelector('.offer-title').textContent=offerTitle(offer);
            var path=parent.legacyAsset(offerImage(offer));
            if(path)card.querySelector('img').src=path;
            card.querySelector('button').onclick=function(){redeem(offer.id);};
            grid.appendChild(card);""")
    f.write_text(s)
