#pragma once
#include <QMainWindow>
#include "core/CommandParser.h"
#include "core/Document.h"

class Viewer;
class CommandLine;

class MainWindow : public QMainWindow {
    Q_OBJECT
public:
    MainWindow();

private slots:
    void runCommand(const QString& cmd);

private:
    void buildMenus();
    void ask(const QString& prefix, const QString& prompt);

    kadrancad::Document doc_;
    kadrancad::CommandParser parser_{doc_};
    Viewer* viewer_ = nullptr;
    CommandLine* cmd_ = nullptr;
};
