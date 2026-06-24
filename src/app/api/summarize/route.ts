import { NextRequest, NextResponse } from 'next/server';
import { LLMClient, Config, HeaderUtils } from 'coze-coding-dev-sdk';

export async function POST(request: NextRequest) {
  try {
    const { diffs, leftDocName, rightDocName } = await request.json();
    
    if (!diffs || diffs.length === 0) {
      return NextResponse.json({ 
        success: false, 
        error: '没有差异需要总结' 
      });
    }

    const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
    const config = new Config();
    const client = new LLMClient(config, customHeaders);

    // 构建差异描述
    const diffDescriptions = diffs.map((diff: {
      type: string;
      value: string;
      oldValue?: string;
      leftStartLine: number;
      leftEndLine: number;
      rightStartLine: number;
      rightEndLine: number;
    }, index: number) => {
      let description = `差异 ${index + 1}:`;
      
      if (diff.type === 'modified') {
        description += `\n- 类型: 修改（原文内容被替换）`;
        description += `\n- 原文位置: 第 ${diff.leftStartLine}-${diff.leftEndLine} 行`;
        description += `\n- 新文档位置: 第 ${diff.rightStartLine}-${diff.rightEndLine} 行`;
        description += `\n- 原文内容:\n${diff.oldValue?.substring(0, 200)}${diff.oldValue && diff.oldValue.length > 200 ? '...' : ''}`;
        description += `\n- 新内容:\n${diff.value.substring(0, 200)}${diff.value.length > 200 ? '...' : ''}`;
      } else if (diff.type === 'added') {
        description += `\n- 类型: 新增（新文档中新增的内容）`;
        description += `\n- 新文档位置: 第 ${diff.rightStartLine}-${diff.rightEndLine} 行`;
        description += `\n- 新增内容:\n${diff.value.substring(0, 200)}${diff.value.length > 200 ? '...' : ''}`;
      } else if (diff.type === 'removed') {
        description += `\n- 类型: 删除（原文中删除的内容）`;
        description += `\n- 原文位置: 第 ${diff.leftStartLine}-${diff.leftEndLine} 行`;
        description += `\n- 删除内容:\n${diff.value.substring(0, 200)}${diff.value.length > 200 ? '...' : ''}`;
      }
      
      return description;
    }).join('\n\n');

    const messages = [
      {
        role: 'system' as const,
        content: `你是一个专业的文档对比分析助手。你的任务是分析文档差异并提供简洁、有价值的总结。
总结应该：
1. 简明扼要，使用要点形式
2. 按修改类型分类（新增、删除、修改）
3. 突出最重要的变化
4. 使用中文回复
5. 控制在200字以内`
      },
      {
        role: 'user' as const,
        content: `请总结以下文档差异：

原文档: ${leftDocName || '文档1'}
新文档: ${rightDocName || '文档2'}

差异详情：
${diffDescriptions}

请提供一个简洁的总结，说明修改后文档与原文档的主要差异。`
      }
    ];

    // 使用流式响应
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          const llmStream = client.stream(messages, {
            model: 'doubao-seed-2-0-lite-260215',
            temperature: 0.7
          });

          for await (const chunk of llmStream) {
            if (chunk.content) {
              const text = chunk.content.toString();
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content: text })}\n\n`));
            }
          }

          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        } catch (error) {
          console.error('Stream error:', error);
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: '生成总结时发生错误' })}\n\n`));
          controller.close();
        }
      }
    });

    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      }
    });
  } catch (error) {
    console.error('API error:', error);
    return NextResponse.json({
      success: false,
      error: '处理请求时发生错误'
    }, { status: 500 });
  }
}