#pragma once
#include <QWidget>

class QLineEdit;
class QPlainTextEdit;

// AutoCAD-style command line: history pane + input, Enter repeats last command.
class CommandLine : public QWidget {
    Q_OBJECT
public:
    explicit CommandLine(QWidget* parent = nullptr);
    void print(const QString& text, bool error = false);

signals:
    void commandEntered(const QString& cmd);

private:
    QPlainTextEdit* history_;
    QLineEdit* input_;
    QString last_;
};
