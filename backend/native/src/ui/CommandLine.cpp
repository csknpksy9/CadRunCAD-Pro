#include "ui/CommandLine.h"

#include <QLineEdit>
#include <QPlainTextEdit>
#include <QVBoxLayout>

CommandLine::CommandLine(QWidget* parent) : QWidget(parent) {
    auto* lay = new QVBoxLayout(this);
    lay->setContentsMargins(6, 4, 6, 4);
    history_ = new QPlainTextEdit(this);
    history_->setReadOnly(true);
    history_->setMaximumHeight(90);
    input_ = new QLineEdit(this);
    input_->setPlaceholderText("Komut yazın...");
    setStyleSheet("QPlainTextEdit,QLineEdit{background:#0F1217;color:#F0F6FC;border:1px solid #262C38;"
                  "font-family:'JetBrains Mono',monospace;font-size:12px}");
    lay->addWidget(history_);
    lay->addWidget(input_);
    connect(input_, &QLineEdit::returnPressed, this, [this] {
        QString t = input_->text().trimmed();
        if (t.isEmpty()) t = last_;
        if (t.isEmpty()) return;
        last_ = t;
        input_->clear();
        emit commandEntered(t);
    });
}

void CommandLine::print(const QString& text, bool error) {
    history_->appendHtml(QString("<span style='color:%1'>%2</span>").arg(error ? "#FF6B6B" : "#9DA7B3", text.toHtmlEscaped()));
}
