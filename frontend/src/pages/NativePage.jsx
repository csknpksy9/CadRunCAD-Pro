import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API } from "@/cad/io";
import { Icon } from "@/components/cad/Icon";

const KW = /\b(class|struct|namespace|public|private|protected|return|if|else|for|const|auto|void|int|double|bool|static|explicit|override|include|using|try|catch|throw|new|enum|signals|slots|emit|true|false|nullptr|std|cmake_minimum_required|project|add_executable|add_library|find_package|target_link_libraries|set|enable_testing|add_test|TEST|EXPECT_NEAR|EXPECT_TRUE|EXPECT_FALSE|ASSERT_TRUE|ASSERT_EQ|EXPECT_EQ)\b/g;

function highlight(code) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const re = /(\/\/[^\n]*|^\s*#[^\n]*)|("(?:[^"\\\n]|\\.)*")|([A-Za-z_]\w*)|([^A-Za-z_"/#]+|.)/gm;
  KW.lastIndex = 0;
  return code.replace(re, (m, com, str, word) => {
    if (com) return `<span style="color:#6A9955">${esc(m)}</span>`;
    if (str) return `<span style="color:#CE9178">${esc(m)}</span>`;
    if (word && new RegExp(`^${KW.source}$`).test(m)) return `<span style="color:#569CD6">${m}</span>`;
    return esc(m);
  });
}

export default function NativePage() {
  const [files, setFiles] = useState([]);
  const [cur, setCur] = useState("README.md");
  useEffect(() => { axios.get(`${API}/native/files`).then((r) => setFiles(r.data)); }, []);
  const file = files.find((f) => f.path === cur) || files[0];
  const html = useMemo(() => (file ? highlight(file.content) : ""), [file]);
  const lines = file ? file.content.split("\n").length : 0;
  return (
    <div className="flex h-screen flex-col bg-[#0B0D10] text-[#D1D7E0]" data-testid="native-page">
      <header className="flex h-[48px] items-center gap-4 border-b border-[#2B3240] bg-[#1E222B] px-5">
        <Link to="/" className="flex items-center gap-1.5 text-[12px] text-[#9DA7B3] hover:text-[#00E5FF]" data-testid="native-back-link"><Icon name="ArrowLeft" size={14} /> Web Studio</Link>
        <div className="h-5 w-px bg-[#2F3746]" />
        <div>
          <div className="text-[14px] font-semibold text-white">OpenCAD Pro Native <span className="ml-2 rounded bg-[#00E5FF]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#00E5FF]">v0.1 minimum</span></div>
          <div className="text-[11px] text-[#6B7585]">C++20 · Qt 6 · OpenCASCADE · CMake + vcpkg · GoogleTest</div>
        </div>
        <a href={`${API}/native/zip`} data-testid="native-download-zip" className="ml-auto flex h-8 items-center gap-2 rounded bg-[#00E5FF] px-4 text-[12px] font-semibold text-[#0B0D10] transition-colors hover:bg-[#5cefff]">
          <Icon name="Download" size={15} /> ZIP olarak indir
        </a>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-[270px] overflow-y-auto border-r border-[#2B3240] bg-[#151820] py-2" data-testid="native-file-tree">
          <div className="px-4 pb-2 text-[10.5px] font-bold uppercase tracking-wider text-[#6B7585]">Kaynak dosyalar ({files.length})</div>
          {files.map((f) => (
            <button key={f.path} onClick={() => setCur(f.path)} data-testid={`native-file-${f.path.replace(/[^\w]+/g, "-")}`}
              className={`flex w-full items-center gap-2 px-4 py-1 text-left font-mono text-[11.5px] transition-colors ${file?.path === f.path ? "bg-[#00E5FF]/12 text-[#00E5FF]" : "text-[#AAB4C2] hover:bg-[#1E2430]"}`}>
              <Icon name={f.path.endsWith(".md") ? "BookOpen" : f.path.endsWith(".txt") || f.path.endsWith(".json") ? "Settings2" : "FileCode2"} size={13} />
              <span className="truncate">{f.path}</span>
              <span className="ml-auto text-[10px] text-[#5E6877]">{(f.size / 1024).toFixed(1)}k</span>
            </button>
          ))}
          <div className="mx-4 mt-4 rounded border border-[#2F3746] bg-[#1A1E27] p-3 text-[11px] leading-relaxed text-[#8C97A7]">
            Bu sürüm bu ortamda derlenemez. ZIP'i indirip README'deki adımlarla kendi bilgisayarınızda derleyin ve <span className="font-mono text-[#C9D1D9]">ctest</span> ile testleri çalıştırın.
          </div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-[32px] items-center border-b border-[#2B3240] bg-[#1A1E27] px-4 font-mono text-[11.5px] text-[#C9D1D9]" data-testid="native-current-file">{file?.path} <span className="ml-3 text-[#5E6877]">{lines} satır</span></div>
          <div className="flex min-h-0 flex-1 overflow-auto bg-[#0F1217] font-mono text-[12px] leading-[19px]">
            <pre className="select-none border-r border-[#1D222C] px-3 py-3 text-right text-[#3C4554]">{Array.from({ length: lines }, (_, i) => i + 1).join("\n")}</pre>
            <pre className="flex-1 px-4 py-3 text-[#D4D4D4]" data-testid="native-code" dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </main>
      </div>
    </div>
  );
}
