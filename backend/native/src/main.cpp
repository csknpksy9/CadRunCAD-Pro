#include <QApplication>
#include "ui/MainWindow.h"

int main(int argc, char** argv) {
    QApplication app(argc, argv);
    QApplication::setApplicationName("OpenCAD Pro Native");
    MainWindow w;
    w.resize(1400, 900);
    w.show();
    return QApplication::exec();
}
