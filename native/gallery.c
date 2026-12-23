#include "liquid-glass.h"
#include "gpu/lens.h"
#include "gtk/pager.h"
#include "gtk/popover.h"
#include "gtk/slider_tests.h"
#include "gtk/surface.h"

#include <stdio.h>
#include <string.h>

/* A standalone host: no media, Glimpse application state or GtkBuilder. */
typedef struct {
    GtkWidget *window, *area, *controls, *seek, *menu, *play, *elapsed;
    GtkWidget *cpu_lens;
    LgChoicePanel settings;
    LgChoice theme;
    LgPager pager;
    GpGlass glass;
    GMainLoop *loop;
    GLuint backdrop, vao;
    GLint viewport_uniform, theme_uniform;
    guint timer, smoke_timer, stage, frames, cpu_draws;
    int page, palette, result;
    gboolean smoke, playing;
} Gallery;

static const char backdrop_fragment[] =
    "#version 330 core\n"
    "uniform vec2 size;"
    "uniform float theme;"
    "out vec4 color;"
    "void main(){"
    "vec2 uv=gl_FragCoord.xy/size; vec2 p=uv-vec2(.56,.46);"
    "float lobes=.5+.5*cos(24.*length(p*vec2(1.,.72)) + 3.*atan(p.y,p.x));"
    "vec3 a=mix(vec3(.10,.12,.27),vec3(.11,.29,.26),theme);"
    "vec3 b=mix(vec3(.96,.24,.31),vec3(.83,.56,.27),theme);"
    "vec3 c=mix(a,b,clamp(.10+.78*uv.x-.12*uv.y+.20*lobes,0.,1.));"
    "float grid=max(step(.972,fract(uv.x*29.)),step(.972,fract(uv.y*19.)));"
    "c+=.07*grid+.07*smoothstep(.86,1.,lobes);"
    "color=vec4(c,1.);"
    "}";

static void native_lens(unsigned char *dst, size_t n, const unsigned char *src, size_t len,
                        guint64 w, guint64 h, int accent) {
    if (glass_render(dst,n,src,len,w,h,accent) != 1) memset(dst,0,n);
}

static cairo_surface_t *sample_lens(GtkWidget *area, int w, int h, double scale) {
    Gallery *g = g_object_get_data(G_OBJECT(gtk_widget_get_root(area)), "glass-demo");
    g->cpu_draws++;
    cairo_surface_t *p = cairo_image_surface_create(CAIRO_FORMAT_ARGB32,w,h);
    cairo_t *cr = cairo_create(p);
    cairo_pattern_t *fill = cairo_pattern_create_linear(0,0,w,h);
    cairo_pattern_add_color_stop_rgb(fill,0,.92,.17,.29);
    cairo_pattern_add_color_stop_rgb(fill,1,.28,.22,.71);
    cairo_set_source(cr,fill); cairo_paint(cr);
    cairo_set_line_width(cr,MAX(1.,scale));
    cairo_set_source_rgba(cr,1.,1.,1.,.28);
    for (double x = 0; x < w+h; x += 8*scale) {
        cairo_move_to(cr,x,0); cairo_line_to(cr,x-h,h);
    }
    cairo_stroke(cr);
    cairo_pattern_destroy(fill);
    cairo_destroy(cr);
    cairo_surface_flush(p);
    return p;
}

static void queue(Gallery *g) { gtk_gl_area_queue_render(GTK_GL_AREA(g->area)); }

static gboolean render(GtkGLArea *area, GdkGLContext *context, Gallery *g) {
    (void)context;
    if (!g->backdrop) {
        g->backdrop=glCreateProgram();
        int linked=0;
        if (gp_glass_compile(g->backdrop,GL_VERTEX_SHADER,gp_glass_vertex) &&
            gp_glass_compile(g->backdrop,GL_FRAGMENT_SHADER,backdrop_fragment)) {
            glLinkProgram(g->backdrop);
            glGetProgramiv(g->backdrop,GL_LINK_STATUS,&linked);
        }
        if (!linked) {
            g_printerr("Native gallery backdrop shader failed\n");
            g->result=1; g_main_loop_quit(g->loop);
            return TRUE;
        }
        glGenVertexArrays(1,&g->vao);
        g->viewport_uniform=glGetUniformLocation(g->backdrop,"size");
        g->theme_uniform=glGetUniformLocation(g->backdrop,"theme");
    }
    GLint vp[4];
    glGetIntegerv(GL_VIEWPORT,vp);
    glUseProgram(g->backdrop);
    glUniform2f(g->viewport_uniform,(float)vp[2],(float)vp[3]);
    glUniform1f(g->theme_uniform,(float)g->palette*.5f);
    glBindVertexArray(g->vao);
    glDrawArrays(GL_TRIANGLES,0,3);
    gp_glass_draw(&g->glass,GTK_WIDGET(area),g->controls);
    glBindVertexArray(0);
    glUseProgram(0);
    g->frames++;
    return TRUE;
}

static void unrealize(GtkGLArea *area, Gallery *g) {
    gtk_gl_area_make_current(area);
    if (gtk_gl_area_get_error(area)) return;
    gp_glass_release(&g->glass);
    if (g->vao) glDeleteVertexArrays(1,&g->vao);
    if (g->backdrop) glDeleteProgram(g->backdrop);
    g->backdrop=g->vao=0;
}

static void scrub(GtkRange *range, Gallery *g) {
    char text[24];
    g_snprintf(text,sizeof text,"00:%02d / 01:00",(int)gtk_range_get_value(range));
    gtk_label_set_text(GTK_LABEL(g->elapsed),text);
    queue(g);
}

static gboolean tick(Gallery *g) {
    double value=gtk_range_get_value(GTK_RANGE(g->seek))+.1;
    gtk_range_set_value(GTK_RANGE(g->seek),value >= 60 ? 0 : value);
    return G_SOURCE_CONTINUE;
}

static void playback(GtkButton *button, Gallery *g) {
    g->playing=!g->playing;
    gtk_button_set_icon_name(button,g->playing ? "media-playback-pause-symbolic":"media-playback-start-symbolic");
    gtk_widget_set_tooltip_text(GTK_WIDGET(button),g->playing ? "Pause":"Play");
    if (g->playing) g->timer=g_timeout_add(100,G_SOURCE_FUNC(tick),g);
    else g_clear_handle_id(&g->timer,g_source_remove);
    queue(g);
}

static void palette(LgChoice *choice, guint picked, gpointer data) {
    (void)choice;
    Gallery *g=data;
    g->palette=(int)picked;
    queue(g);
}

static void page_jump(int page, gpointer data) {
    Gallery *g=data;
    g->page=page;
    lg_pager_set(&g->pager,page,3);
    lg_choice_model(&g->theme,g->theme.model,(guint)page);
    palette(&g->theme,(guint)page,g);
}

static void cycle(GtkButton *button, Gallery *g) {
    (void)button;
    page_jump((g->page+1)%3,g);
}

static gboolean close_window(GtkWindow *window, Gallery *g) {
    (void)window;
    g_main_loop_quit(g->loop);
    return TRUE;
}

static GtkWidget *icon_button(const char *icon, const char *description, gboolean toggle) {
    GtkWidget *w=toggle ? gtk_toggle_button_new() : gtk_button_new();
    gtk_button_set_icon_name(GTK_BUTTON(w),icon);
    gtk_widget_set_tooltip_text(w,description);
    gtk_accessible_update_property(GTK_ACCESSIBLE(w),GTK_ACCESSIBLE_PROPERTY_LABEL,description,-1);
    return w;
}

static void setup(Gallery *g) {
    GtkWidget *win=g->window=gtk_window_new();
    gtk_window_set_title(GTK_WINDOW(win),"Blood Liquid Glass");
    gtk_window_set_default_size(GTK_WINDOW(win),900,620);
    g_object_set_data(G_OBJECT(win),"glass-demo",g);
    g_signal_connect(win,"close-request",G_CALLBACK(close_window),g);

    GtkCssProvider *css=gtk_css_provider_new();
    gtk_css_provider_load_from_string(css,
        ".glass-title { color:#fff6eb; font-weight:800; font-size:86px; letter-spacing:-5px; }"
        ".glass-tag { color:#fff1e0; font-size:11px; font-weight:700; letter-spacing:4px; }"
        ".glass-bar { padding:8px 14px; color:#fff8f6; background:#281d30; border-radius:999px; }"
        ".glass-bar.gp-refracted, .gp-refracted > button.gp-glass-button { background:transparent; box-shadow:none; }"
        ".glass-bar button { min-width:36px; min-height:36px; padding:0; color:#fff8f6; border:none; }"
        ".glass-bar label { font:12px monospace; }"
#include "gtk/slider.css.h"
    );
    gtk_style_context_add_provider_for_display(gtk_widget_get_display(win),GTK_STYLE_PROVIDER(css),
        GTK_STYLE_PROVIDER_PRIORITY_APPLICATION+1);
    g_object_unref(css);

    GtkWidget *root=gtk_overlay_new();
    gtk_window_set_child(GTK_WINDOW(win),root);
    GtkWidget *area=g->area=gtk_gl_area_new();
    gtk_gl_area_set_allowed_apis(GTK_GL_AREA(area),GDK_GL_API_GL);
    gtk_gl_area_set_required_version(GTK_GL_AREA(area),3,3);
    gtk_gl_area_set_auto_render(GTK_GL_AREA(area),FALSE);
    gtk_overlay_set_child(GTK_OVERLAY(root),area);
    g_signal_connect(area,"render",G_CALLBACK(render),g);
    g_signal_connect(area,"unrealize",G_CALLBACK(unrealize),g);

    GtkWidget *hero=gtk_box_new(GTK_ORIENTATION_VERTICAL,4);
    gtk_widget_set_halign(hero,GTK_ALIGN_START);
    gtk_widget_set_valign(hero,GTK_ALIGN_START);
    gtk_widget_set_margin_start(hero,42);
    gtk_widget_set_margin_top(hero,36);
    gtk_widget_set_can_target(hero,FALSE);
    GtkWidget *tag=gtk_label_new("BLOOD / OPTICS IN MOTION");
    gtk_widget_set_halign(tag,GTK_ALIGN_START);
    gtk_widget_add_css_class(tag,"glass-tag");
    gtk_box_append(GTK_BOX(hero),tag);
    GtkWidget *title=gtk_label_new("Liquid\nGlass.");
    gtk_widget_add_css_class(title,"glass-title");
    gtk_box_append(GTK_BOX(hero),title);
    gtk_overlay_add_overlay(GTK_OVERLAY(root),hero);

    GtkWidget *cpu=gtk_button_new_with_label("CPU lens");
    gtk_widget_set_tooltip_text(cpu,"Blood CPU lens; change backdrop");
    gtk_widget_set_halign(cpu,GTK_ALIGN_END);
    gtk_widget_set_valign(cpu,GTK_ALIGN_START);
    gtk_widget_set_margin_end(cpu,24);
    gtk_widget_set_margin_top(cpu,26);
    gtk_overlay_add_overlay(GTK_OVERLAY(root),cpu);
    g->cpu_lens=lg_surface_attach(cpu,120,TRUE,native_lens,sample_lens);
    g_signal_connect(cpu,"clicked",G_CALLBACK(cycle),g);

    lg_pager_init(&g->pager,page_jump,g);
    gtk_widget_set_halign(g->pager.box,GTK_ALIGN_START);
    gtk_widget_set_valign(g->pager.box,GTK_ALIGN_END);
    gtk_widget_set_margin_start(g->pager.box,30);
    gtk_widget_set_margin_bottom(g->pager.box,88);
    gtk_overlay_add_overlay(GTK_OVERLAY(root),g->pager.box);
    lg_pager_set(&g->pager,0,3);
    lg_surface_attach(g->pager.prev,36,FALSE,native_lens,NULL);
    lg_surface_attach(g->pager.next,36,FALSE,native_lens,NULL);

    GtkWidget *bar=g->controls=gtk_box_new(GTK_ORIENTATION_HORIZONTAL,8);
    gtk_widget_add_css_class(bar,"glass-bar");
    gtk_widget_set_valign(bar,GTK_ALIGN_END);
    gtk_widget_set_margin_start(bar,24);
    gtk_widget_set_margin_end(bar,24);
    gtk_widget_set_margin_bottom(bar,22);
    gtk_overlay_add_overlay(GTK_OVERLAY(root),bar);

    g->play=icon_button("media-playback-start-symbolic","Play",FALSE);
    gtk_box_append(GTK_BOX(bar),g->play);
    gp_glass_button(area,g->play);
    g_signal_connect(g->play,"clicked",G_CALLBACK(playback),g);
    g->seek=gtk_scale_new_with_range(GTK_ORIENTATION_HORIZONTAL,0,60,.1);
    gtk_scale_set_draw_value(GTK_SCALE(g->seek),FALSE);
    gtk_accessible_update_property(GTK_ACCESSIBLE(g->seek),GTK_ACCESSIBLE_PROPERTY_LABEL,"Playback position",-1);
    gtk_widget_set_hexpand(g->seek,TRUE);
    gtk_box_append(GTK_BOX(bar),g->seek);
    lg_slider_bind(g->seek,bar,area);
    g->elapsed=gtk_label_new(NULL);
    gtk_box_append(GTK_BOX(bar),g->elapsed);
    g_signal_connect(g->seek,"value-changed",G_CALLBACK(scrub),g);
    gtk_range_set_value(GTK_RANGE(g->seek),18);

    g->menu=icon_button("view-more-horizontal-symbolic","Settings",TRUE);
    gtk_box_append(GTK_BOX(bar),g->menu);
    gp_glass_button(area,g->menu);
    lg_popover_new(&g->settings,root,area,g->menu);
    g->settings.bind=gp_glass_button;
    lg_choice_init(&g->theme,&g->settings,"palette","Backdrop","preferences-desktop-wallpaper-symbolic",palette,g);
    const char *names[]={"Bloom","Neon","Amber",NULL};
    g_autoptr(GtkStringList) themes=gtk_string_list_new(names);
    lg_choice_model(&g->theme,themes,0);

    gtk_window_present(GTK_WINDOW(win));
}

static gboolean verify(Gallery *g) {
    if (g->stage == 0) {
        if (!g->frames || !g->glass.program || !g->cpu_draws ||
            gtk_gl_area_get_error(GTK_GL_AREA(g->area)) ||
            !gtk_widget_has_css_class(g->seek,"gp-liquid")) goto failed;
        gtk_toggle_button_set_active(GTK_TOGGLE_BUTTON(g->menu),TRUE);
    } else if (g->stage == 1) {
        if (!gtk_widget_get_mapped(g->settings.panel) ||
            !gtk_widget_has_css_class(g->settings.panel,"gp-refracted")) goto failed;
        g_signal_emit_by_name(g->theme.link,"clicked");
        if (gtk_stack_get_visible_child(GTK_STACK(g->settings.panel))!=g->theme.page) goto failed;
        g_signal_emit_by_name(lg_choice_item(&g->theme,2),"clicked");
        if (g->palette!=2) goto failed;
        gtk_toggle_button_set_active(GTK_TOGGLE_BUTTON(g->menu),FALSE);
        g_signal_emit_by_name(g->play,"clicked");
        gtk_range_set_value(GTK_RANGE(g->seek),25);
    } else {
        if (gtk_widget_get_visible(g->settings.panel) || !g->playing ||
            gtk_range_get_value(GTK_RANGE(g->seek))<=25.0) goto failed;
        g_signal_emit_by_name(g->pager.next,"clicked");
        if (g->page!=1 || g->palette!=1) goto failed;
        g_print("Native gallery: OpenGL glass, Blood CPU lens, slider, playback, popover, choice and pager OK\n");
        g->smoke_timer=0;
        g_main_loop_quit(g->loop);
        return G_SOURCE_REMOVE;
    }
    g->stage++;
    return G_SOURCE_CONTINUE;
failed:
    g_printerr("Native gallery smoke failed at stage %u (frames=%u, CPU draws=%u)\n",g->stage,g->frames,g->cpu_draws);
    g->result=1;
    g->smoke_timer=0;
    g_main_loop_quit(g->loop);
    return G_SOURCE_REMOVE;
}

int main(int argc, char **argv) {
    Gallery g={.smoke=argc==2 && !strcmp(argv[1],"--smoke")};
    if (argc>1 && !g.smoke) { fprintf(stderr,"usage: %s [--smoke]\n",argv[0]); return 2; }
    gtk_init();
    if (g.smoke) lg_slider_test();
    g.loop=g_main_loop_new(NULL,FALSE);
    setup(&g);
    if (g.smoke) g.smoke_timer=g_timeout_add(700,G_SOURCE_FUNC(verify),&g);
    g_main_loop_run(g.loop);
    g_clear_handle_id(&g.timer,g_source_remove);
    g_clear_handle_id(&g.smoke_timer,g_source_remove);
    gtk_window_destroy(GTK_WINDOW(g.window));
    g_main_loop_unref(g.loop);
    return g.result;
}
