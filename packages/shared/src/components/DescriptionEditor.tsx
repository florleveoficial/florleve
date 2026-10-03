"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import { FontSize, TextStyle } from "@tiptap/extension-text-style";
import Placeholder from "@tiptap/extension-placeholder";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  CodeXml,
  Copy,
  Eraser,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Type,
  Underline as UnderlineIcon,
} from "lucide-react";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { cn } from "../lib/utils";
import { sanitizeRichText } from "../lib/rich-text";

type DescriptionEditorProps = {
  value: string;
  onChange: (html: string) => void;
};

const TOOLBAR_BASE =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-[#4B4656] transition-colors hover:bg-[#F3E8FF] hover:text-[#6D28D9] disabled:pointer-events-none disabled:opacity-40";

const FONT_SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 48];

// Estilos que o Tiptap gera por conta própria (não indicam HTML avançado).
const TIPTAP_GENERATED_STYLES =
  /style="text-align:\s*(?:left|center|right|justify)\s*"|style="font-size:\s*[0-9.]+px"/gi;

/**
 * Detecção de HTML avançado: <style>, <section>, <div>, class=, style=
 * (fora dos gerados pelo Tiptap), <table>, <article>, <header>, <footer>...
 * Conteúdo avançado NUNCA passa pelo editor Tiptap para não ser destruído.
 */
export function isAdvancedHtml(html: string): boolean {
  const source = (html ?? "").trim();
  if (!source) return false;
  if (
    /<(?:style|section|div|table|thead|tbody|tr|article|header|footer|picture|video|audio|iframe|embed|object)\b/i.test(
      source,
    )
  ) {
    return true;
  }
  if (/\bclass\s*=/i.test(source)) return true;
  return /\bstyle\s*=/.test(source.replace(TIPTAP_GENERATED_STYLES, ""));
}

function isValidHttpUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function ToolbarButton({
  active,
  disabled,
  label,
  onClick,
  onMouseDown,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  onMouseDown?: (event: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      onMouseDown={onMouseDown}
      className={cn(TOOLBAR_BASE, active && "bg-[#F3E8FF] text-[#6D28D9]")}
    >
      {children}
    </button>
  );
}

export function DescriptionEditor({ value, onChange }: DescriptionEditorProps) {
  const [mode, setMode] = useState<"visual" | "html">("visual");
  const [htmlDraft, setHtmlDraft] = useState(value);
  const [rawHtml, setRawHtml] = useState(value);
  const [isAdvanced, setIsAdvanced] = useState(() => isAdvancedHtml(value));
  const [previewHtml, setPreviewHtml] = useState("");
  const [copied, setCopied] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [imageAlt, setImageAlt] = useState("");
  const [imageError, setImageError] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
        },
      }),
      Image.configure({ allowBase64: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      FontSize.configure({ types: ["textStyle"] }),
      TextStyle,
      Placeholder.configure({
        placeholder: "Digite ou cole a descrição do produto...",
      }),
    ],
    content: "",
    editorProps: {
      handlePaste: (_view, event) => {
        // 1) Fonte REAL do clipboard: text/html sempre tem precedência.
        const pastedHtml = (event.clipboardData?.getData("text/html") ?? "").trim();
        // 2) Fallback: se não há text/html estruturado, tenta text/plain que
        //    contenha HTML de verdade (ex.: copiado de clientes de e-mail).
        const pastedPlain = (event.clipboardData?.getData("text/plain") ?? "").trim();
        const plainLooksLikeHtml = /<(?:!DOCTYPE|html|style|section|div|table|thead|tbody|tr|article|header|footer|picture|video|audio|iframe|embed|object|img|h[1-6]|ul|ol|li)\b/i.test(
          pastedPlain,
        );
        if (!pastedHtml && !plainLooksLikeHtml) return false;
        // 3) Bloqueia o Tiptap — HTML do clipboard NUNCA passa pelo ProseMirror.
        event.preventDefault();
        const sourceToUse = pastedHtml || pastedPlain;
        void sanitizeRichText(sourceToUse).then((cleaned) => {
          if (mode === "visual") {
            // No modo visual: insere o conteúdo sanitizado no editor Tiptap
            // e mantém o modo visual. NÃO muda para modo HTML automaticamente.
            editor.chain().focus().insertContent(cleaned).run();
            onChange(editor.getHTML());
          } else {
            // No modo HTML: atualiza o draft e o estado avançado
            setHtmlDraft(cleaned);
            setRawHtml(cleaned);
            setIsAdvanced(isAdvancedHtml(cleaned));
            onChange(cleaned);
          }
        });
        return true;
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getHTML());
    },
  });

  // Sincroniza com mudanças vindas de fora (ex.: novo produto / reabrir produto).
  useEffect(() => {
    if (!editor) return;
    const advanced = isAdvancedHtml(value);
    setIsAdvanced(advanced);
    if (advanced) {
      setRawHtml(value);
      return;
    }
    if (mode === "html") {
      setHtmlDraft(value);
      return;
    }
    if ((editor.getHTML() || "") !== (value ?? "")) {
      editor.commands.setContent(value || "");
    }
  }, [editor, value, mode]);

  // Prévia segura (iframe com srcDoc) apenas para HTML avançado.
  useEffect(() => {
    let cancelled = false;
    if (!isAdvanced || mode !== "visual") {
      setPreviewHtml("");
      return;
    }
    sanitizeRichText(rawHtml || "")
      .then((result) => {
        if (!cancelled) setPreviewHtml(result);
      })
      .catch(() => {
        if (!cancelled) setPreviewHtml(rawHtml);
      });
    return () => {
      cancelled = true;
    };
  }, [rawHtml, isAdvanced, mode]);

  const state = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => {
      if (!currentEditor) {
        return {
          paragraph: true,
          level: 0,
          bold: false,
          italic: false,
          underline: false,
          bulletList: false,
          orderedList: false,
          link: false,
          alignLeft: true,
          alignCenter: false,
          alignRight: false,
          fontSize: null,
        };
      }
      return {
        paragraph: currentEditor.isActive("paragraph"),
        level: currentEditor.isActive("heading", { level: 1 })
          ? 1
          : currentEditor.isActive("heading", { level: 2 })
            ? 2
            : currentEditor.isActive("heading", { level: 3 })
              ? 3
              : 0,
        bold: currentEditor.isActive("bold"),
        italic: currentEditor.isActive("italic"),
        underline: currentEditor.isActive("underline"),
        bulletList: currentEditor.isActive("bulletList"),
        orderedList: currentEditor.isActive("orderedList"),
        link: currentEditor.isActive("link"),
        alignLeft: currentEditor.isActive({ textAlign: "left" }),
        alignCenter: currentEditor.isActive({ textAlign: "center" }),
        alignRight: currentEditor.isActive({ textAlign: "right" }),
        fontSize: (currentEditor.getAttributes("textStyle") as { fontSize?: unknown }).fontSize as
          string | null | undefined,
      };
    },
  });

  const tiptapActive = state ?? {
    paragraph: true,
    level: 0,
    bold: false,
    italic: false,
    underline: false,
    bulletList: false,
    orderedList: false,
    link: false,
    alignLeft: true,
    alignCenter: false,
    alignRight: false,
    fontSize: null,
  };


  const focusEditor = () => editor?.chain().focus().run();

  // ── Edição visual direta na prévia avançada (iframe contentEditable) ───────────
  // O iframe NUNCA recebe scripts (sandbox sem allow-scripts); allow-same-origin
  // permite ao editor acessar contentDocument para edição visual SEGURA.
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

  // ── Refs para edição visual ESTÁVEL no iframe avançado ──────────────────────
  // A causa do "perde o foco ao digitar": o preview era re-sanitizado a cada
  // mudança de rawHtml e o srcDoc do iframe era recriado a cada tecla — o iframe
  // recarregava e zero o foco/cursor. Agora o srcDoc fica ESTÁVEL durante a
  // edição; o conteúdo é sincronizado com debounce e um flush imediato no final.
  const advancedEditingRef = useRef(false);
  const advancedCacheRef = useRef("");
  const advancedTimerRef = useRef<number | null>(null);
  const advancedFlushingRef = useRef(false);

  const getAdvancedDoc = () => previewFrameRef.current?.contentDocument ?? null;

  const [advActive, setAdvActive] = useState({
    bold: false,
    italic: false,
    underline: false,
    bulletList: false,
    orderedList: false,
    alignLeft: false,
    alignCenter: false,
    alignRight: false,
    link: false,
    level: 0,
    fontSize: null as string | null,
  });

  const visActive = isAdvanced ? advActive : tiptapActive;

  const refreshAdvancedActive = () => {
    const doc = getAdvancedDoc();
    if (!doc) return;
    const formatBlock = (doc.queryCommandValue("formatBlock") || "").toLowerCase();
    const level = formatBlock === "p"
      ? 0
      : formatBlock === "h1"
        ? 1
        : formatBlock === "h2"
          ? 2
          : formatBlock === "h3"
            ? 3
            : 0;
    // Detecta o tamanho REAL (px) do conteúdo sob o cursor: sobe a partir da
    // âncora da seleção até achar o primeiro elemento com `font-size` explícito
    // (estilo do span que aplicamos) e converte para "NNpx".
    const sel = doc.getSelection();
    let node: Node | null = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).startContainer : null;
    if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;
    let detectedPx: string | null = null;
    while (node && node !== doc.body && node.nodeType === Node.ELEMENT_NODE) {
      const fontSize = (node as HTMLElement).style?.fontSize;
      if (fontSize && /^\d+(?:\.\d+)?px$/.test(fontSize)) {
        detectedPx = fontSize;
        break;
      }
      node = node.parentNode;
    }
    setAdvActive({
      bold: doc.queryCommandState("bold"),
      italic: doc.queryCommandState("italic"),
      underline: doc.queryCommandState("underline"),
      bulletList: doc.queryCommandState("insertUnorderedList"),
      orderedList: doc.queryCommandState("insertOrderedList"),
      alignLeft: doc.queryCommandState("justifyLeft"),
      alignCenter: doc.queryCommandState("justifyCenter"),
      alignRight: doc.queryCommandState("justifyRight"),
      link: !!doc.queryCommandEnabled("unlink"),
      level,
      fontSize: detectedPx,
    });
  };

  // Sincronização EXTERNA com debounce: atualiza o onChange do pai SEM tocar no
  // srcDoc — assim o iframe NÃO recarrega e o foco/cursor permanece estável
  // durante a digitação no modo avançado.
  const syncAdvancedExternal = async () => {
    if (advancedFlushingRef.current) return;
    const inner = advancedCacheRef.current || "";
    if (!inner || inner === rawHtml) return;
    try {
      const cleaned = await sanitizeRichText(inner);
      if (cleaned !== rawHtml) onChange(cleaned);
    } catch {
      // mantém o estado atual em caso de falha na sanitização
    }
  };

  // A cada tecla apenas guardamos o HTML atual e agendamos o debounce. NADA é
  // escrito de volta no rawHtml/srcDoc enquanto o iframe estiver sendo editado.
  const queueAdvancedSync = () => {
    const doc = getAdvancedDoc();
    if (!doc?.body) return;
    advancedEditingRef.current = true;
    advancedCacheRef.current = doc.body.innerHTML || "";
    if (advancedTimerRef.current) window.clearTimeout(advancedTimerRef.current);
    advancedTimerRef.current = window.setTimeout(() => {
      advancedTimerRef.current = null;
      void syncAdvancedExternal();
    }, 600);
  };

  // Flush pontual (blur/salvar/Editar HTML/troca de modo/desmontar): sanitiza e
  // realimenta o estado real + onChange. Chamado apenas quando não está mais
  // digitando, então atualizar o srcDoc aqui não derruba foco/cursor.
  const flushAdvancedSync = async () => {
    if (advancedFlushingRef.current) return;
    advancedFlushingRef.current = true;
    try {
      if (advancedTimerRef.current) {
        window.clearTimeout(advancedTimerRef.current);
        advancedTimerRef.current = null;
      }
      const doc = getAdvancedDoc();
      if (!doc?.body) return;
      const inner = advancedCacheRef.current || doc.body.innerHTML || "";
      advancedCacheRef.current = "";
      advancedEditingRef.current = false;
      if (inner === rawHtml) return;
      const cleaned = await sanitizeRichText(inner);
      if (cleaned === rawHtml) return;
      setRawHtml(cleaned);
      onChange(cleaned);
    } catch {
      // mantém o estado atual em caso de falha na sanitização
    } finally {
      advancedFlushingRef.current = false;
    }
  };

  // Sincronização imediata usada pelas ações de toolbar (que não movem o
  // cursor para fora do iframe): apenas marca a prévia como suja para o próximo
  // flush, sem reescrever o srcDoc em tempo real.
  const syncAdvancedPreview = () => {
    const doc = getAdvancedDoc();
    if (!doc?.body) return;
    const inner = doc.body.innerHTML || "";
    if (inner === rawHtml) return;
    advancedEditingRef.current = true;
    advancedCacheRef.current = inner;
    if (advancedTimerRef.current) window.clearTimeout(advancedTimerRef.current);
    advancedTimerRef.current = window.setTimeout(() => {
      advancedTimerRef.current = null;
      void syncAdvancedExternal();
    }, 600);
  };

  const runAdvancedCommand = (command: string, value?: string) => {
    const doc = getAdvancedDoc();
    if (!doc) return;
    doc.execCommand(command, false, value);
    syncAdvancedPreview();
    refreshAdvancedActive();
  };

  // Conecta o iframe avançado: NUNCA re-sanitiza nem reescreve o srcDoc durante
  // a digitação (isso recarregava o iframe e derrubava foco/cursor a cada tecla).
  // O conteúdo digitado vai para o cache via queueAdvancedSync (debounce) e só é
  // sanitizado/realimentado quando o usuário REALMENTE sai (blur).
  const setupAdvancedEditing = () => {
    const doc = getAdvancedDoc();
    if (!doc?.body) return;
    doc.body.contentEditable = "true";
    doc.body.spellcheck = false;
    doc.designMode = "on";
    doc.addEventListener("input", queueAdvancedSync);
    doc.addEventListener("blur", () => void flushAdvancedSync());
    doc.addEventListener("selectionchange", refreshAdvancedActive);
    doc.addEventListener("keyup", refreshAdvancedActive);
    doc.addEventListener("mouseup", refreshAdvancedActive);
  };

  const applyFormat = (level: number) => {
    if (isAdvanced) {
      runAdvancedCommand("formatBlock", level === 0 ? "p" : `h${level}`);
      return;
    }
    if (!editor) return;
    if (level === 0) {
      editor.chain().focus().setParagraph().run();
      return;
    }
    const headingLevel = level as 1 | 2 | 3;
    if (!editor.isActive("heading", { level: headingLevel })) {
      editor.chain().focus().toggleHeading({ level: headingLevel }).run();
    } else {
      editor.chain().focus().run();
    }
  };

  const applyAdvancedFontSize = (sizePx: string) => {
    const doc = getAdvancedDoc();
    if (!doc) return;
    const sel = doc.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const anchorEl = (range.commonAncestorContainer?.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as HTMLElement)
      : (range.commonAncestorContainer?.parentElement as HTMLElement | null)) as HTMLElement | null;
    const existingSpan = anchorEl?.closest?.("span[style*='font-size']") as HTMLElement | null;
    if (sizePx) {
      // Antianinhamento: se a seleção já está num span com o MESMO px, apenas
      // re-sincroniza (não cria span dentro de span desnecessariamente).
      if (existingSpan && (existingSpan.style.fontSize || "").toLowerCase() === sizePx.toLowerCase()) {
        refreshAdvancedActive();
        return;
      }
      // Aplica o tamanho REAL em px: <span style="font-size: Xpx">…</span>.
      const span = doc.createElement("span");
      span.style.fontSize = sizePx;
      try {
        range.surroundContents(span);
      } catch {
        // Fallback: seleção parcial em nó não-texto — extrai e reinsere.
        const fragment = range.extractContents();
        span.appendChild(fragment);
        range.insertNode(span);
      }
      sel.removeAllRanges();
      const nextRange = doc.createRange();
      nextRange.selectNodeContents(span);
      sel.addRange(nextRange);
    } else if (existingSpan) {
      // "Padrão": remove o font-size do span mais próximo (sem trocar o HTML real).
      existingSpan.style.removeProperty("font-size");
      if (!existingSpan.getAttribute("style")) existingSpan.removeAttribute("style");
    }
    void syncAdvancedPreview();
    refreshAdvancedActive();
  };

  const applyFontSize = (sizePx: string) => {
    if (isAdvanced) {
      const doc = getAdvancedDoc();
      if (!doc) return;
      const sel = doc.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      if (!range) return;
      // Não-aninhamento: se já existe um span com font-size exatamente igual
      // ao escolhido, apenas sincroniza e mantém a seleção (sem span extra).
      let node: Node | null = range.commonAncestorContainer;
      while (node && node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.style?.fontSize && el.style.fontSize === sizePx) {
          void syncAdvancedPreview();
          refreshAdvancedActive();
          return;
        }
        node = el.parentNode;
      }
      // Span REAL com px escolhido no estilo inline (contorno da seleção).
      const span = doc.createElement("span");
      if (sizePx) span.style.fontSize = sizePx;
      try {
        range.surroundContents(span);
      } catch {
        // seleção parcial (imagem/link): extrai e re-insere envolvido no span
        const fragment = range.extractContents();
        span.appendChild(fragment);
        range.insertNode(span);
      }
      // preserva a seleção para continuar editando sem perder foco/cursor
      sel?.removeAllRanges();
      const nextRange = doc.createRange();
      nextRange.selectNodeContents(span);
      sel?.addRange(nextRange);
      void syncAdvancedPreview();
      refreshAdvancedActive();
      return;
    }
    if (!editor) return;
    if (!sizePx) {
      editor.chain().focus().unsetFontSize().removeEmptyTextStyle().run();
      return;
    }
    editor.chain().focus().setFontSize(sizePx).run();
  };

  const toggleBold = () => {
    if (isAdvanced) {
      runAdvancedCommand("bold");
      return;
    }
    editor?.chain().focus().toggleBold().run();
  };
  const toggleItalic = () => {
    if (isAdvanced) {
      runAdvancedCommand("italic");
      return;
    }
    editor?.chain().focus().toggleItalic().run();
  };
  const toggleUnderline = () => {
    if (isAdvanced) {
      runAdvancedCommand("underline");
      return;
    }
    editor?.chain().focus().toggleUnderline().run();
  };
  const toggleBulletList = () => {
    if (isAdvanced) {
      runAdvancedCommand("insertUnorderedList");
      return;
    }
    editor?.chain().focus().toggleBulletList().run();
  };
  const toggleOrderedList = () => {
    if (isAdvanced) {
      runAdvancedCommand("insertOrderedList");
      return;
    }
    editor?.chain().focus().toggleOrderedList().run();
  };
  const setAlignLeft = () => {
    if (isAdvanced) {
      runAdvancedCommand("justifyLeft");
      return;
    }
    editor?.chain().focus().setTextAlign("left").run();
  };
  const setAlignCenter = () => {
    if (isAdvanced) {
      runAdvancedCommand("justifyCenter");
      return;
    }
    editor?.chain().focus().setTextAlign("center").run();
  };
  const setAlignRight = () => {
    if (isAdvanced) {
      runAdvancedCommand("justifyRight");
      return;
    }
    editor?.chain().focus().setTextAlign("right").run();
  };
  const clearFormatting = () => {
    if (isAdvanced) {
      runAdvancedCommand("removeFormat");
      runAdvancedCommand("formatBlock", "p");
      return;
    }
    editor?.chain().focus().unsetAllMarks().clearNodes().run();
  };
  const unlink = () => {
    if (isAdvanced) {
      runAdvancedCommand("unlink");
      return;
    }
    editor?.chain().focus().unsetLink().run();
  };

  const openImageDialog = () => {
    setImageUrl("");
    setImageAlt("");
    setImageError("");
    setImageOpen(true);
  };

  const submitImage = () => {
    if (!editor) return;
    if (!isValidHttpUrl(imageUrl)) {
      setImageError("Informe uma URL válida começando com http:// ou https://.");
      return;
    }
    editor.chain().focus().setImage({ src: imageUrl.trim(), alt: imageAlt.trim() }).run();
    setImageOpen(false);
  };

  const openLinkDialog = () => {
    if (!editor) return;
    const href = editor.getAttributes("link")["href"] as string | undefined;
    setLinkUrl(href ?? "");
    setLinkError("");
    setLinkOpen(true);
  };

  const submitLink = () => {
    if (!editor) return;
    if (!isValidHttpUrl(linkUrl)) {
      setLinkError("Informe uma URL válida começando com http:// ou https://.");
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: linkUrl.trim(), target: "_blank", rel: "noopener noreferrer" })
      .run();
    setLinkOpen(false);
  };

  const toggleHtmlMode = () => {
    if (mode === "visual") {
      // Entra no modo HTML. Para conteúdo avançado NADA passa pelo Tiptap.
      setHtmlDraft(isAdvanced ? rawHtml : editor ? editor.getHTML() : value);
      setMode("html");
      return;
    }
    // Fazendo a volta: se o código virou avançado, nunca se alimenta o Tiptap.
    if (isAdvancedHtml(htmlDraft)) {
      setRawHtml(htmlDraft);
      setIsAdvanced(true);
      onChange(htmlDraft);
      setMode("visual");
      return;
    }
    if (editor) {
      editor.commands.setContent(htmlDraft || "");
      onChange(editor.getHTML());
    }
    setIsAdvanced(false);
    setMode("visual");
  };

  const copyHtml = async () => {
    const target = mode === "html" ? htmlDraft : rawHtml;
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      return;
    }
  };

  return (
    <div className="description-editor mt-2 overflow-hidden rounded-xl border border-[#E9E1F1] bg-white">
      {mode === "visual" ? (
        <>
          {isAdvanced ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1ECF8] bg-[#FAF8FC] px-3 py-2">
              <span className="flex items-center gap-2 text-xs font-medium text-[#6D7280]">
                <Eye className="size-4 text-[#6D28D9]" />
                Prévia editável do HTML avançado — o código original é preservado intacto.
              </span>
              <button
                type="button"
                onClick={toggleHtmlMode}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#F3E8FF] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] transition-colors hover:bg-[#E9D8FF]"
              >
                <CodeXml className="size-3.5" />
                Editar HTML
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-1 border-b border-[#F1ECF8] bg-[#FAF8FC] px-3 py-2">
            <select
              value={visActive.level}
              onChange={(e) => applyFormat(Number(e.target.value))}
              aria-label="Formato do texto"
              className="h-9 rounded-md border border-[#EDE9F3] bg-white px-2 pr-7 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
            >
              <option value={0}>Parágrafo</option>
              <option value={1}>Título 1</option>
              <option value={2}>Título 2</option>
              <option value={3}>Título 3</option>
            </select>

            <select
              value={visActive.fontSize ?? ""}
              onChange={(e) => applyFontSize(e.target.value)}
              aria-label="Tamanho da fonte"
              className="h-9 rounded-md border border-[#EDE9F3] bg-white px-2 pr-7 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
            >
              <option value="">Padrão</option>
              {FONT_SIZES.map((size) => (
                <option key={size} value={`${size}px`}>
                  {size}px
                </option>
              ))}
            </select>

            <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

            <ToolbarButton label="Negrito" active={visActive.bold} onClick={toggleBold}>
              <Bold className="size-4" />
            </ToolbarButton>
            <ToolbarButton label="Itálico" active={visActive.italic} onClick={toggleItalic}>
              <Italic className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Sublinhado"
              active={visActive.underline}
              onClick={toggleUnderline}
            >
              <UnderlineIcon className="size-4" />
            </ToolbarButton>

            <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

            <ToolbarButton label="Lista" active={visActive.bulletList} onClick={toggleBulletList}>
              <List className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Lista numerada"
              active={visActive.orderedList}
              onClick={toggleOrderedList}
            >
              <ListOrdered className="size-4" />
            </ToolbarButton>

            <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

            <ToolbarButton
              label="Alinhar à esquerda"
              active={visActive.alignLeft}
              onClick={setAlignLeft}
            >
              <AlignLeft className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Centralizar"
              active={visActive.alignCenter}
              onClick={setAlignCenter}
            >
              <AlignCenter className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Alinhar à direita"
              active={visActive.alignRight}
              onClick={setAlignRight}
            >
              <AlignRight className="size-4" />
            </ToolbarButton>

            <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

            <ToolbarButton label="Inserir link" active={visActive.link} onClick={openLinkDialog}>
              <Link2 className="size-4" />
            </ToolbarButton>
            <ToolbarButton label="Remover link" disabled={!visActive.link} onClick={unlink}>
              <Link2Off className="size-4" />
            </ToolbarButton>
            <ToolbarButton label="Inserir imagem" onClick={openImageDialog}>
              <ImageIcon className="size-4" />
            </ToolbarButton>

            <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

            <ToolbarButton label="Limpar formatação" onClick={clearFormatting}>
              <Eraser className="size-4" />
            </ToolbarButton>

            <div className="ml-auto">
              <ToolbarButton label="Alternar modo HTML" onClick={toggleHtmlMode} active={false}>
                <CodeXml className="size-4" />
              </ToolbarButton>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1ECF8] bg-[#FAF8FC] px-3 py-2">
          <span className="flex items-center gap-2 text-xs font-medium text-[#6D7280]">
            <CodeXml className="size-4" />
            Modo HTML
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void copyHtml()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#6D28D9] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#5B21B6]"
            >
              {copied ? (
                <>
                  <Check className="size-3.5" />
                  HTML copiado
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  COPIAR HTML
                </>
              )}
            </button>
            <button
              type="button"
              onClick={toggleHtmlMode}
              className="rounded-md bg-[#F3E8FF] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] transition-colors hover:bg-[#E9D8FF]"
            >
              Voltar ao editor visual
            </button>
          </div>
        </div>
      )}

      {mode === "visual" ? (
        isAdvanced ? (
          <div className="border-t border-[#F1ECF8] bg-white">
            <iframe
              ref={previewFrameRef}
              title="Prévia editável da descrição do produto"
              srcDoc={previewHtml}
              sandbox="allow-same-origin"
              onLoad={setupAdvancedEditing}
              className="min-h-[320px] w-full bg-white"
            />
            <p className="border-t border-[#F1ECF8] bg-[#FAF8FC] px-3 py-2 text-xs text-[#6D7280]">
              Právisa editável e segura do HTML avançado — clique no texto e edite direto na
              barra acima. Scripts continuam bloqueados. Use “Editar HTML” apenas se quiser
              alterar o código-fonte.
            </p>
          </div>
        ) : (
          <EditorContent
            editor={editor}
            onClick={focusEditor}
            className="description-editor-content"
          />
        )
      ) : (
        <textarea
          value={htmlDraft}
          onChange={(e) => {
            setHtmlDraft(e.target.value);
            onChange(e.target.value);
          }}
          spellCheck={false}
          aria-label="Código HTML da descrição"
          className="block h-[320px] w-full resize-y rounded-b-xl bg-[#14121A] px-4 py-3 font-mono text-[13px] leading-relaxed text-[#D8F6B4] outline-none placeholder:text-[#7A7586]"
          placeholder="<h2>Meu produto</h2>..."
        />
      )}

      <Dialog open={imageOpen} onOpenChange={setImageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar imagem</DialogTitle>
            <DialogDescription>
              Insira uma imagem na descrição usando o endereço (URL) dela.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="image-url">URL da imagem</Label>
              <Input
                id="image-url"
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="mt-2"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="image-alt">Texto alternativo</Label>
              <Input
                id="image-alt"
                value={imageAlt}
                onChange={(e) => setImageAlt(e.target.value)}
                placeholder="Produto Flor Leve"
                className="mt-2"
              />
            </div>
            {imageError ? <p className="text-sm text-red-500">{imageError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-full" onClick={() => setImageOpen(false)}>
              Cancelar
            </Button>
            <Button className="rounded-full" onClick={submitImage}>
              Adicionar imagem
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Inserir link</DialogTitle>
            <DialogDescription>Informe o endereço para onde o link deve apontar.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="link-url">URL</Label>
              <Input
                id="link-url"
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                className="mt-2"
                autoFocus
              />
            </div>
            {linkError ? <p className="text-sm text-red-500">{linkError}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-full" onClick={() => setLinkOpen(false)}>
              Cancelar
            </Button>
            <Button className="rounded-full" onClick={submitLink}>
              Adicionar link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}