"use client"

import type React from "react"

import { useRef, useState, useEffect } from "react"
import { Send, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"

type Message = {
  id: string
  role: "user" | "assistant"
  content: string
}

// 生成唯一 ID。不使用 crypto.randomUUID()，因为它仅在安全上下文（HTTPS/localhost）可用，
// 在非 HTTPS 的预览 iframe 中会抛错导致发送失败。
function genId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function ChatWindow() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    })
  }, [messages, isLoading])

  // 自适应输入框高度
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  async function sendMessage() {
    const text = input.trim()
    if (!text || isLoading) return

    const userMessage: Message = {
      id: genId(),
      role: "user",
      content: text,
    }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setInput("")
    setIsLoading(true)

    const assistantId = genId()
    setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "" }])

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      })

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "请求失败")
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
        )
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "出现了一些问题，请稍后再试。"
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: `抱歉，${message}` } : m,
        ),
      )
    } finally {
      setIsLoading(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // 仅在输入法未组字时，Enter 才发送（keyCode 229 表示组字中）
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const isEmpty = messages.length === 0

  return (
    <div className="flex h-dvh w-full flex-col bg-background">
      {/* 顶部标题栏 */}
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
        <div className="leading-tight">
          <h1 className="text-sm font-semibold text-foreground">栖心</h1>
          <p className="text-xs text-muted-foreground">你的温暖 AI 伙伴</p>
        </div>
      </header>

      {/* 消息区域 */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6">
          {isEmpty ? (
            <div className="flex flex-col items-center gap-3 pt-20 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <Sparkles className="size-6" aria-hidden="true" />
              </span>
              <h2 className="text-balance text-lg font-medium text-foreground">
                你好，我是栖心
              </h2>
              <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
                有什么想聊的吗？无论是倾诉、提问还是闲聊，我都在这里。
              </p>
            </div>
          ) : (
            messages.map((m) => <MessageBubble key={m.id} message={m} />)
          )}
          {isLoading && messages[messages.length - 1]?.content === "" && (
            <div className="flex items-center gap-1.5 px-1 text-muted-foreground">
              <span className="size-2 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
              <span className="size-2 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
              <span className="size-2 animate-bounce rounded-full bg-current" />
            </div>
          )}
        </div>
      </div>

      {/* 输入区域 */}
      <div className="border-t border-border bg-background px-4 py-3">
        <div className="mx-auto flex w-full max-w-2xl items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="说点什么吧…"
            aria-label="输入消息"
            className="max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Button
            type="button"
            size="icon"
            onClick={sendMessage}
            disabled={!input.trim() || isLoading}
            aria-label="发送"
            className="size-9 shrink-0 rounded-xl"
          >
            <Send className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <p className="mx-auto mt-2 max-w-2xl text-center text-xs text-muted-foreground">
          按 Enter 发送，Shift + Enter 换行
        </p>
      </div>
    </div>
  )
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user"
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
          isUser
            ? "rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md bg-secondary text-secondary-foreground"
        }`}
      >
        {message.content || "…"}
      </div>
    </div>
  )
}
