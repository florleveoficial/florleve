"use client";

import { useEffect, useState } from "react";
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
  CodeXml,
  Eraser,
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

type DescriptionEditorProps = {
  value: string;
  onChange: (html: string) => void;
};

const TOOLBAR_BASE =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-[#4B4656] transition-colors hover:bg-[#F3E8FF] hover:text-[#6D28D9] disabled:pointer-events-none disabled:opacity-40";

const FONT_SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 48];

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
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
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
      className={cn(TOOLBAR_BASE, active && "bg-[#F3E8FF] text-[#6D28D9]")}
    >
      {children}
    </button>
  );
}

export function DescriptionEditor({ value, onChange }: DescriptionEditorProps) {
  const [mode, setMode] = useState<"visual" | "html">("visual");
  const [htmlDraft, setHtmlDraft] = useState(value);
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
    content: value,
    onUpdate: ({ editor: currentEditor }) => {
      onChange(currentEditor.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() === value) return;
    if (mode === "html") return;
    editor.commands.setContent(value || "");
  }, [editor, value, mode]);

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

  const activeState = state ?? {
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

  const applyFormat = (level: number) => {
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

  const applyFontSize = (sizePx: string) => {
    if (!editor) return;
    if (!sizePx) {
      editor.chain().focus().unsetFontSize().removeEmptyTextStyle().run();
      return;
    }
    editor.chain().focus().setFontSize(sizePx).run();
  };

  const toggleBold = () => editor?.chain().focus().toggleBold().run();
  const toggleItalic = () => editor?.chain().focus().toggleItalic().run();
  const toggleUnderline = () => editor?.chain().focus().toggleUnderline().run();
  const toggleBulletList = () => editor?.chain().focus().toggleBulletList().run();
  const toggleOrderedList = () => editor?.chain().focus().toggleOrderedList().run();
  const setAlignLeft = () => editor?.chain().focus().setTextAlign("left").run();
  const setAlignCenter = () => editor?.chain().focus().setTextAlign("center").run();
  const setAlignRight = () => editor?.chain().focus().setTextAlign("right").run();
  const clearFormatting = () => editor?.chain().focus().unsetAllMarks().clearNodes().run();
  const unlink = () => editor?.chain().focus().unsetLink().run();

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
    if (!editor) return;
    if (mode === "visual") {
      setHtmlDraft(editor.getHTML());
      setMode("html");
    } else {
      editor.commands.setContent(htmlDraft || "<p></p>");
      onChange(editor.getHTML());
      setMode("visual");
    }
  };

  return (
    <div className="description-editor mt-2 overflow-hidden rounded-xl border border-[#E9E1F1] bg-white">
      {mode === "visual" ? (
        <div className="flex flex-wrap items-center gap-1 border-b border-[#F1ECF8] bg-[#FAF8FC] px-3 py-2">
          <select
            value={activeState.level}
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
            value={activeState.fontSize ?? ""}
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

          <ToolbarButton label="Negrito" active={activeState.bold} onClick={toggleBold}>
            <Bold className="size-4" />
          </ToolbarButton>
          <ToolbarButton label="Itálico" active={activeState.italic} onClick={toggleItalic}>
            <Italic className="size-4" />
          </ToolbarButton>
          <ToolbarButton
            label="Sublinhado"
            active={activeState.underline}
            onClick={toggleUnderline}
          >
            <UnderlineIcon className="size-4" />
          </ToolbarButton>

          <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

          <ToolbarButton label="Lista" active={activeState.bulletList} onClick={toggleBulletList}>
            <List className="size-4" />
          </ToolbarButton>
          <ToolbarButton
            label="Lista numerada"
            active={activeState.orderedList}
            onClick={toggleOrderedList}
          >
            <ListOrdered className="size-4" />
          </ToolbarButton>

          <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

          <ToolbarButton
            label="Alinhar à esquerda"
            active={activeState.alignLeft}
            onClick={setAlignLeft}
          >
            <AlignLeft className="size-4" />
          </ToolbarButton>
          <ToolbarButton
            label="Centralizar"
            active={activeState.alignCenter}
            onClick={setAlignCenter}
          >
            <AlignCenter className="size-4" />
          </ToolbarButton>
          <ToolbarButton
            label="Alinhar à direita"
            active={activeState.alignRight}
            onClick={setAlignRight}
          >
            <AlignRight className="size-4" />
          </ToolbarButton>

          <span className="mx-1 hidden h-5 w-px bg-[#EDE9F3] sm:block" />

          <ToolbarButton label="Inserir link" active={activeState.link} onClick={openLinkDialog}>
            <Link2 className="size-4" />
          </ToolbarButton>
          <ToolbarButton label="Remover link" disabled={!activeState.link} onClick={unlink}>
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
      ) : (
        <div className="flex items-center justify-between border-b border-[#F1ECF8] bg-[#FAF8FC] px-3 py-2">
          <span className="flex items-center gap-2 text-xs font-medium text-[#6D7280]">
            <CodeXml className="size-4" />
            Modo HTML
          </span>
          <button
            type="button"
            onClick={toggleHtmlMode}
            className="rounded-md bg-[#F3E8FF] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] transition-colors hover:bg-[#E9D8FF]"
          >
            Voltar ao editor visual
          </button>
        </div>
      )}

      {mode === "visual" ? (
        <EditorContent
          editor={editor}
          onClick={focusEditor}
          className="description-editor-content"
        />
      ) : (
        <textarea
          value={htmlDraft}
          onChange={(e) => setHtmlDraft(e.target.value)}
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
