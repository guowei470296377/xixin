import { SYSTEM_PROMPT } from "@/lib/system-prompt"

export const runtime = "edge"

type ChatMessage = {
  role: "user" | "assistant" | "system"
  content: string
}

export async function POST(req: Request) {
  const apiKey = process.env.DEEPSEEK_API_KEY
  const apiBase = process.env.DEEPSEEK_API_BASE || "https://api.deepseek.com/v1"

  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "服务器未配置 DEEPSEEK_API_KEY 环境变量。" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    )
  }

  let messages: ChatMessage[]
  try {
    const body = await req.json()
    messages = body.messages
    if (!Array.isArray(messages)) {
      throw new Error("messages 必须是数组")
    }
  } catch {
    return new Response(JSON.stringify({ error: "请求体格式错误。" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    })
  }

  // 拼接系统提示词与对话历史
  const payloadMessages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...messages.filter((m) => m.role !== "system"),
  ]

  const endpoint = `${apiBase.replace(/\/$/, "")}/chat/completions`

  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: payloadMessages,
      stream: true,
    }),
  })

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => "")
    return new Response(
      JSON.stringify({ error: "调用 DeepSeek API 失败。", detail: errText }),
      { status: 502, headers: { "Content-Type": "application/json" } },
    )
  }

  // 将 DeepSeek 的 SSE 流解析为纯文本增量流，返回给前端
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstream.body!.getReader()
      let buffer = ""

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split("\n")
          buffer = lines.pop() || ""

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed.startsWith("data:")) continue
            const data = trimmed.slice(5).trim()
            if (data === "[DONE]") {
              controller.close()
              return
            }
            try {
              const json = JSON.parse(data)
              const delta = json.choices?.[0]?.delta?.content
              if (delta) {
                controller.enqueue(encoder.encode(delta))
              }
            } catch {
              // 忽略无法解析的行
            }
          }
        }
        controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  })
}
