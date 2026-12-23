"""Generate browser shaders from the exact Glimpse GPU material."""
from pathlib import Path
import re, json, ast
p=Path(__file__).resolve().parents[1]
src=(p/'pkg/liquid-glass/gpu/lens.h').read_text()
thumb=(p/'pkg/liquid-glass/gpu/thumb.glsl.h').read_text()
def decode(s):
    return ''.join(ast.literal_eval(x) for x in re.findall(r'"(?:\\.|[^"\\])*"',s))
# Match C string fragments only, not quote characters in comments.
def fragments(name):
    x=src.split(f'static const char {name}[] =',1)[1]
    return x.split('";',1)[0]+'"'
def strip_comments(s):
    return re.sub(r'//[^\n]*','',s)
vertex=decode(strip_comments(fragments('gp_glass_vertex')))
fragment=fragments('gp_glass_fragment')
a,b=fragment.split('#include "thumb.glsl.h"')
fragment=decode(strip_comments(a))+decode(strip_comments(thumb))+decode(strip_comments(b))
# Web-only optional material parameters. Defaults reproduce the copied GLSL.
fragment=fragment.replace("uniform float corner, button, opacity, detail, buttonBase;", "uniform float corner, button, opacity, detail, buttonBase; uniform int materialTone; uniform float refractionScale, blurScale;")
fragment=fragment.replace("p + .93*radius*ray.xy/(-ray.z)", "p + refractionScale*.93*radius*ray.xy/(-ray.z)")
fragment=fragment.replace("vec2 split = n.xy*.74*pow(slope,4.);", "vec2 split = refractionScale*n.xy*.74*pow(slope,4.);")
fragment=fragment.replace("vec2 k = vec2(corner < 500. ? 2.4 : .95);", "vec2 k = blurScale*vec2(corner < 500. ? 2.4 : .95);")
fragment=fragment.replace("c *= .64-.33*dot(c,vec3(.21,.72,.07));", "if(materialTone==1) c=c*.18+vec3(.57,.047,.149); else if(materialTone==2) c=c*.39+vec3(.545,.537,.541); else {c *= .64-.33*dot(c,vec3(.21,.72,.07));")
fragment=fragment.replace("c += vec3(.067,.052,.061);", "c += vec3(.067,.052,.061);}")
def es(s):
    return s.replace('#version 330 core\n','#version 300 es\nprecision highp float;\nprecision highp int;\n',1)
(p/'web/shaders.js').write_text('// Generated from pkg/liquid-glass/gpu, do not edit.\nexport const vertex = '+json.dumps(es(vertex))+';\nexport const fragment = '+json.dumps(es(fragment))+';\n')
