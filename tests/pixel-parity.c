#include "liquid-glass.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int fixture(unsigned w, unsigned h, int accent, int source_kind, int valid) {
    size_t n=(size_t)w*h*4, out_len=valid ? n : n-4;
    unsigned char *dst=malloc(n), *src=malloc(n);
    if (!dst || !src) { free(dst); free(src); return 1; }
    memset(dst,0xa5,n);
    for (unsigned y=0;y<h;y++) for (unsigned x=0;x<w;x++) {
        unsigned char *p=src+((size_t)y*w+x)*4;
        p[0]=(unsigned char)(13*x+7*y);
        p[1]=(unsigned char)(x^((y*29)&255));
        p[2]=(unsigned char)(((x/5+y/3)%2)*255);
        p[3]=(unsigned char)(x+3*y); /* Backdrop alpha is intentionally ignored. */
    }
    const unsigned char *backdrop=source_kind ? src : NULL;
    size_t src_len=source_kind==1 ? n : source_kind==2 ? n-1 : 0;
    int status=glass_render(dst,out_len,backdrop,src_len,w,h,accent);
    int failed=status!=valid || blood_last_trap_code()!=0;
    if (!failed && fwrite(dst,1,n,stdout)!=n) failed=1;
    free(dst);
    free(src);
    return failed;
}

int main(void) {
    for (int accent=0; accent<=2; accent++) {
        if (fixture(160,44,accent,1,1) || fixture(160,44,accent,0,1)) return 1;
    }
    if (fixture(4,2,0,1,1) || fixture(42,42,2,2,1) ||
        fixture(384,218,0,1,1) || fixture(80,36,0,1,0)) return 1;
    return fflush(stdout)==EOF;
}
