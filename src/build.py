import base64, pathlib
S = pathlib.Path(__file__).parent
html = (S/"template.html").read_text(encoding="utf-8")
m = {"IMG_HERO":"hero","IMG_W1":"work1","IMG_W2":"work2","IMG_W3":"work3","IMG_W4":"work4",
     "IMG_D1":"det1","IMG_D2":"det2","IMG_D3":"det3"}
for token, name in m.items():
    b = (S/"webp"/f"{name}.webp").read_bytes()
    uri = "data:image/webp;base64," + base64.b64encode(b).decode()
    assert "{{%s}}" % token in html, token
    html = html.replace("{{%s}}" % token, uri)
out = S.parent/"index.html"
out.write_text(html, encoding="utf-8")
print(out, out.stat().st_size, "bytes")
