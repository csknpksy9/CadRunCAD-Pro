#include "ui/MainWindow.h"
#include "ui/CommandLine.h"
#include "ui/Viewer.h"

#include <QFileDialog>
#include <QInputDialog>
#include <QMenuBar>
#include <QStatusBar>
#include <QVBoxLayout>

MainWindow::MainWindow() {
    setWindowTitle("OpenCAD Pro Native");
    auto* central = new QWidget(this);
    auto* lay = new QVBoxLayout(central);
    lay->setContentsMargins(0, 0, 0, 0);
    viewer_ = new Viewer(central);
    cmd_ = new CommandLine(central);
    lay->addWidget(viewer_, 1);
    lay->addWidget(cmd_);
    setCentralWidget(central);
    setStyleSheet("QMainWindow{background:#0B0D10} QMenuBar{background:#1E222B;color:#D1D7E0}"
                  "QMenu{background:#1E222B;color:#D1D7E0} QStatusBar{background:#181B22;color:#8C97A7}");
    connect(cmd_, &CommandLine::commandEntered, this, &MainWindow::runCommand);
    buildMenus();
    statusBar()->showMessage("Hazir. Komut yazin (ör. REC 0,0 100,50 ardindan EXTRUDE 20)");
}

void MainWindow::ask(const QString& prefix, const QString& prompt) {
    bool ok = false;
    const QString v = QInputDialog::getText(this, prefix, prompt, QLineEdit::Normal, {}, &ok);
    if (ok && !v.isEmpty()) runCommand(prefix + " " + v);
}

void MainWindow::buildMenus() {
    auto* file = menuBar()->addMenu("&Dosya");
    file->addAction("STEP Aç...", [this] {
        const QString f = QFileDialog::getOpenFileName(this, "STEP Aç", {}, "STEP (*.step *.stp)");
        if (!f.isEmpty()) runCommand("IMPORT " + f);
    });
    file->addAction("STEP Dışa Aktar...", [this] {
        const QString f = QFileDialog::getSaveFileName(this, "STEP Kaydet", "model.step", "STEP (*.step *.stp)");
        if (!f.isEmpty()) runCommand("EXPORT " + f);
    });
    file->addAction("STL Dışa Aktar...", [this] {
        const QString f = QFileDialog::getSaveFileName(this, "STL Kaydet", "model.stl", "STL (*.stl)");
        if (!f.isEmpty()) runCommand("STLOUT " + f);
    });
    file->addSeparator();
    file->addAction("Çıkış", this, &QWidget::close);

    auto* edit = menuBar()->addMenu("D&üzen");
    edit->addAction("Geri Al", QKeySequence::Undo, [this] { runCommand("UNDO"); });

    auto* draw = menuBar()->addMenu("Ç&iz");
    draw->addAction("Line", [this] { ask("LINE", "x1,y1 x2,y2"); });
    draw->addAction("Circle", [this] { ask("CIRCLE", "cx,cy r"); });
    draw->addAction("Rectangle", [this] { ask("REC", "x1,y1 x2,y2"); });

    auto* solid = menuBar()->addMenu("&Katı");
    solid->addAction("Extrude", [this] { ask("EXTRUDE", "Yükseklik"); });
    solid->addAction("Revolve", [this] { ask("REVOLVE", "x1,y1 x2,y2 açı"); });
    solid->addAction("Kutu", [this] { ask("BOX", "x,y,z l w h"); });
    solid->addAction("Silindir", [this] { ask("CYL", "x,y,z r h"); });

    auto* mod = menuBar()->addMenu("&Değiştir");
    mod->addAction("Union", [this] { ask("UNION", "govde1 govde2"); });
    mod->addAction("Subtract", [this] { ask("SUBTRACT", "govde1 govde2"); });

    auto* view = menuBar()->addMenu("&Görünüm");
    view->addAction("Zoom Extents", [this] { viewer_->fitAll(); });

    menuBar()->addMenu("&Yardım")->addAction("Komutlar", [this] {
        cmd_->print("LINE, CIRCLE, REC, EXTRUDE, REVOLVE, BOX, CYL, UNION, SUBTRACT, IMPORT, EXPORT, STLOUT, UNDO");
    });
}

void MainWindow::runCommand(const QString& cmd) {
    cmd_->print("Komut: " + cmd);
    const auto r = parser_.execute(cmd.toStdString());
    cmd_->print(QString::fromStdString(r.message), !r.ok);
    if (r.ok) viewer_->display(doc_);
}
