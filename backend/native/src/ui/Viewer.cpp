#include "ui/Viewer.h"

#include <AIS_Shape.hxx>
#include <Aspect_DisplayConnection.hxx>
#include <BRepBuilderAPI_MakeEdge.hxx>
#include <OpenGl_GraphicDriver.hxx>
#include <QMouseEvent>
#include <QWheelEvent>
#include <gp_Pnt.hxx>
#ifdef _WIN32
#include <WNT_Window.hxx>
#elif defined(__APPLE__)
#include <Cocoa_Window.hxx>
#else
#include <Xw_Window.hxx>
#endif

Viewer::Viewer(QWidget* parent) : QWidget(parent) {
    setAttribute(Qt::WA_PaintOnScreen);
    setAttribute(Qt::WA_NoSystemBackground);
    setMouseTracking(true);
}

void Viewer::init() {
    Handle(Aspect_DisplayConnection) conn = new Aspect_DisplayConnection();
    Handle(OpenGl_GraphicDriver) driver = new OpenGl_GraphicDriver(conn);
    viewer_ = new V3d_Viewer(driver);
    viewer_->SetDefaultLights();
    viewer_->SetLightOn();
    ctx_ = new AIS_InteractiveContext(viewer_);
    ctx_->SetDisplayMode(AIS_Shaded, false);
    view_ = viewer_->CreateView();
    const auto wid = (Aspect_Drawable)winId();
#ifdef _WIN32
    Handle(WNT_Window) wnd = new WNT_Window((Aspect_Handle)wid);
#elif defined(__APPLE__)
    Handle(Cocoa_Window) wnd = new Cocoa_Window((NSView*)wid);
#else
    Handle(Xw_Window) wnd = new Xw_Window(conn, wid);
#endif
    view_->SetWindow(wnd);
    if (!wnd->IsMapped()) wnd->Map();
    view_->SetBackgroundColor(Quantity_Color(0.043, 0.051, 0.063, Quantity_TOC_RGB));
    view_->SetProj(V3d_XposYnegZpos);
    view_->TriedronDisplay(Aspect_TOTP_LEFT_LOWER, Quantity_NOC_WHITE, 0.08);
}

void Viewer::display(const kadrancad::Document& doc) {
    if (ctx_.IsNull()) init();
    ctx_->RemoveAll(false);
    for (const auto& [a, b] : doc.lines()) {
        auto edge = BRepBuilderAPI_MakeEdge(gp_Pnt(a.x, a.y, 0), gp_Pnt(b.x, b.y, 0)).Edge();
        Handle(AIS_Shape) s = new AIS_Shape(edge);
        s->SetColor(Quantity_NOC_CYAN);
        ctx_->Display(s, false);
    }
    for (const auto& body : doc.bodies()) {
        Handle(AIS_Shape) s = new AIS_Shape(body.shape);
        s->SetColor(Quantity_Color(0.6, 0.68, 0.78, Quantity_TOC_RGB));
        ctx_->Display(s, AIS_Shaded, 0, false);
    }
    fitAll();
}

void Viewer::fitAll() {
    if (view_.IsNull()) return;
    view_->FitAll(0.1);
    view_->Redraw();
}

void Viewer::paintEvent(QPaintEvent*) {
    if (ctx_.IsNull()) init();
    view_->Redraw();
}

void Viewer::resizeEvent(QResizeEvent*) {
    if (!view_.IsNull()) view_->MustBeResized();
}

void Viewer::mousePressEvent(QMouseEvent* e) {
    last_ = e->pos();
    if (!view_.IsNull() && e->button() == Qt::LeftButton) view_->StartRotation(last_.x(), last_.y());
}

void Viewer::mouseMoveEvent(QMouseEvent* e) {
    if (view_.IsNull()) return;
    if (e->buttons() & Qt::LeftButton) view_->Rotation(e->pos().x(), e->pos().y());
    else if (e->buttons() & Qt::MiddleButton) view_->Pan(e->pos().x() - last_.x(), last_.y() - e->pos().y());
    last_ = e->pos();
}

void Viewer::wheelEvent(QWheelEvent* e) {
    if (view_.IsNull()) return;
    const auto p = e->position().toPoint();
    view_->StartZoomAtPoint(p.x(), p.y());
    view_->ZoomAtPoint(p.x(), p.y(), p.x() + e->angleDelta().y() / 8, p.y());
}
