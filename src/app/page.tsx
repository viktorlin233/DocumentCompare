'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { 
  Upload, 
  ArrowLeftRight, 
  FileText, 
  File, 
  AlertCircle, 
  CheckCircle2, 
  ChevronRight,
  RefreshCw,
  Download,
  Eye,
  FileType
} from 'lucide-react';
import { cn } from '@/lib/utils';
import * as diff from 'diff';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// 类型定义
interface DocumentFile {
  name: string;
  content: string;
  type: string;
  size: number;
  lines: string[];
}

interface DiffItem {
  type: 'added' | 'removed' | 'unchanged';
  value: string;
  startLine: number;
  endLine: number;
}

interface DiffResult {
  items: DiffItem[];
  similarityScore: number;
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

// PDF 解析函数
async function parsePDF(buffer: ArrayBuffer): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  let fullText = '';
  
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => {
        if ('str' in item) return item.str;
        return '';
      })
      .join(' ');
    fullText += pageText + '\n';
  }
  
  return fullText;
}

// Word 文档解析函数
async function parseWord(buffer: ArrayBuffer): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value;
}

// 文件解析函数
async function parseFile(file: File): Promise<DocumentFile> {
  const fileName = file.name.toLowerCase();
  let content = '';
  let fileType = '';

  if (fileName.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    content = await parsePDF(buffer);
    fileType = 'PDF';
  } else if (fileName.endsWith('.doc') || fileName.endsWith('.docx')) {
    const buffer = await file.arrayBuffer();
    content = await parseWord(buffer);
    fileType = 'Word';
  } else if (fileName.endsWith('.txt')) {
    content = await file.text();
    fileType = 'TXT';
  } else if (fileName.endsWith('.md') || fileName.endsWith('.markdown')) {
    content = await file.text();
    fileType = 'Markdown';
  } else {
    throw new Error('不支持的文件格式，请上传 PDF、Word、TXT 或 Markdown 文件');
  }

  const lines = content.split('\n');
  
  return {
    name: file.name,
    content,
    type: fileType,
    size: file.size,
    lines
  };
}

// 文档比对函数 - 改进版本，记录准确行号
function compareDocuments(doc1: DocumentFile, doc2: DocumentFile): DiffResult {
  const diffResult = diff.diffLines(doc1.content, doc2.content);
  
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;
  
  let leftLineNum = 1;
  let rightLineNum = 1;
  
  const items: DiffItem[] = [];
  
  diffResult.forEach((part) => {
    const lines = part.value.split('\n');
    // 移除最后一个空行（如果原文本末尾有换行符）
    if (lines[lines.length - 1] === '' && lines.length > 1) {
      lines.pop();
    }
    const lineCount = lines.length;
    
    if (part.added) {
      const startLine = rightLineNum;
      addedCount += lineCount;
      rightLineNum += lineCount;
      items.push({
        type: 'added',
        value: part.value,
        startLine,
        endLine: rightLineNum - 1
      });
    } else if (part.removed) {
      const startLine = leftLineNum;
      removedCount += lineCount;
      leftLineNum += lineCount;
      items.push({
        type: 'removed',
        value: part.value,
        startLine,
        endLine: leftLineNum - 1
      });
    } else {
      unchangedCount += lineCount;
      leftLineNum += lineCount;
      rightLineNum += lineCount;
      items.push({
        type: 'unchanged',
        value: part.value,
        startLine: leftLineNum - lineCount,
        endLine: leftLineNum - 1
      });
    }
  });

  // 计算相似度
  const totalLines = doc1.lines.length + doc2.lines.length;
  const similarityScore = totalLines > 0 
    ? Math.round((unchangedCount * 2 / totalLines) * 100) 
    : 0;

  return {
    items,
    similarityScore,
    addedCount,
    removedCount,
    unchangedCount
  };
}

// Markdown 渲染样式
const markdownStyles = {
  h1: 'text-2xl font-bold mb-4 mt-6',
  h2: 'text-xl font-semibold mb-3 mt-5',
  h3: 'text-lg font-medium mb-2 mt-4',
  p: 'mb-4 leading-relaxed',
  ul: 'list-disc list-inside mb-4 space-y-1',
  ol: 'list-decimal list-inside mb-4 space-y-1',
  li: 'ml-2',
  code: 'bg-muted px-1 py-0.5 rounded text-sm font-mono',
  pre: 'bg-muted p-4 rounded-lg mb-4 overflow-x-auto font-mono text-sm',
  blockquote: 'border-l-4 border-muted-foreground pl-4 italic mb-4',
  strong: 'font-semibold',
  em: 'italic',
  a: 'text-primary underline hover:no-underline',
};

// 文档内容渲染组件
function DocumentContent({ docFile, highlightedLines }: { 
  docFile: DocumentFile; 
  highlightedLines?: { start: number; end: number; type: 'added' | 'removed' };
}) {
  if (docFile.type === 'Markdown') {
    return (
      <div className="p-4 prose prose-sm max-w-none dark:prose-invert">
        <ReactMarkdown 
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => <h1 className={markdownStyles.h1}>{children}</h1>,
            h2: ({ children }) => <h2 className={markdownStyles.h2}>{children}</h2>,
            h3: ({ children }) => <h3 className={markdownStyles.h3}>{children}</h3>,
            p: ({ children }) => <p className={markdownStyles.p}>{children}</p>,
            ul: ({ children }) => <ul className={markdownStyles.ul}>{children}</ul>,
            ol: ({ children }) => <ol className={markdownStyles.ol}>{children}</ol>,
            li: ({ children }) => <li className={markdownStyles.li}>{children}</li>,
            code: ({ className, children, ...props }) => {
              const isInline = !className;
              return isInline 
                ? <code className={markdownStyles.code} {...props}>{children}</code>
                : <code className={cn(markdownStyles.pre, className)} {...props}>{children}</code>;
            },
            pre: ({ children }) => <pre className={markdownStyles.pre}>{children}</pre>,
            blockquote: ({ children }) => <blockquote className={markdownStyles.blockquote}>{children}</blockquote>,
            strong: ({ children }) => <strong className={markdownStyles.strong}>{children}</strong>,
            em: ({ children }) => <em className={markdownStyles.em}>{children}</em>,
            a: ({ href, children }) => <a href={href} className={markdownStyles.a} target="_blank" rel="noopener noreferrer">{children}</a>,
          }}
        >
          {docFile.content}
        </ReactMarkdown>
      </div>
    );
  }

  // 纯文本渲染（带行号和高亮）
  return (
    <div className="p-4">
      {docFile.lines.map((line, index) => {
        const lineNum = index + 1;
        const isHighlighted = highlightedLines && 
          lineNum >= highlightedLines.start && 
          lineNum <= highlightedLines.end;
        
        return (
          <div 
            key={index}
            id={`line-${lineNum}`}
            className={cn(
              "flex gap-3 py-0.5 hover:bg-muted/50 transition-colors",
              isHighlighted && highlightedLines.type === 'removed' && "bg-red-100 dark:bg-red-900/30",
              isHighlighted && highlightedLines.type === 'added' && "bg-green-100 dark:bg-green-900/30"
            )}
          >
            <span className="text-muted-foreground text-xs w-8 text-right select-none shrink-0">
              {lineNum}
            </span>
            <span className="font-mono text-sm whitespace-pre flex-1">
              {line || ' '}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// 文件上传组件
interface FileUploaderProps {
  onFileLoaded: (doc: DocumentFile) => void;
  slot: 'left' | 'right';
  docFile: DocumentFile | null;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  highlightedLines?: { start: number; end: number; type: 'added' | 'removed' } | null;
  onScroll?: () => void;
}

function FileUploader({ 
  onFileLoaded, 
  slot,
  docFile,
  scrollRef,
  highlightedLines,
  onScroll
}: FileUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    setIsLoading(true);
    setError(null);
    
    try {
      const doc = await parseFile(file);
      onFileLoaded(doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : '文件解析失败');
    } finally {
      setIsLoading(false);
    }
  }, [onFileLoaded]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div 
      className={cn(
        "relative h-full flex flex-col overflow-hidden",
        isDragging && "bg-primary/5"
      )}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      {docFile ? (
        <div className="flex flex-col h-full overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/30 shrink-0">
            <div className="flex items-center gap-2">
              {docFile.type === 'Word' ? <FileType className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
              <span className="font-medium text-sm truncate max-w-[200px]">
                {docFile.name}
              </span>
              <Badge variant="outline" className="text-xs">
                {docFile.type}
              </Badge>
            </div>
            <div className="flex items-center gap-1">
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={handleClick}
                className="h-7"
                title="更换文件"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              <Button 
                variant="ghost" 
                size="sm"
                className="h-7"
                title="下载文件"
                onClick={() => {
                  const blob = new Blob([docFile.content], { type: 'text/plain' });
                  const url = URL.createObjectURL(blob);
                  const anchor = window.document.createElement('a');
                  anchor.href = url;
                  anchor.download = docFile.name;
                  anchor.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          <ScrollArea 
            className="flex-1 overflow-auto"
            ref={scrollRef}
            onScroll={onScroll}
          >
            <DocumentContent 
              docFile={docFile} 
              highlightedLines={highlightedLines ?? undefined}
            />
          </ScrollArea>
        </div>
      ) : (
        <div 
          className="flex-1 flex flex-col items-center justify-center p-8 cursor-pointer hover:bg-muted/50 transition-colors"
          onClick={handleClick}
        >
          {isLoading ? (
            <div className="flex flex-col items-center gap-3">
              <RefreshCw className="h-8 w-8 animate-spin text-primary" />
              <span className="text-sm text-muted-foreground">正在解析文件...</span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 text-destructive">
              <AlertCircle className="h-8 w-8" />
              <span className="text-sm">{error}</span>
              <Button variant="outline" size="sm" onClick={handleClick}>
                重新上传
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div className={cn(
                "p-4 rounded-full border-2 border-dashed transition-colors",
                isDragging ? "border-primary bg-primary/10" : "border-muted-foreground/30"
              )}>
                <Upload className={cn(
                  "h-8 w-8 transition-colors",
                  isDragging ? "text-primary" : "text-muted-foreground"
                )} />
              </div>
              <div className="text-center">
                <p className="font-medium">点击或拖拽上传文件</p>
                <p className="text-sm text-muted-foreground mt-1">
                  支持 PDF、Word、TXT、Markdown 格式
                </p>
              </div>
            </div>
          )}
        </div>
      )}
      
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.txt,.md,.markdown"
        className="hidden"
        onChange={handleInputChange}
      />
    </div>
  );
}

// 差异清单组件
interface DiffPanelProps {
  diffResult: DiffResult | null;
  onJumpToLine: (side: 'left' | 'right', diffItem: DiffItem) => void;
  leftDoc: DocumentFile | null;
  rightDoc: DocumentFile | null;
}

function DiffPanel({ 
  diffResult, 
  onJumpToLine,
  leftDoc,
  rightDoc
}: DiffPanelProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  
  const diffItems = useMemo(() => {
    if (!diffResult) return [];
    return diffResult.items.filter(item => item.type !== 'unchanged');
  }, [diffResult]);

  if (!diffResult || !leftDoc || !rightDoc) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="text-center">
          <Eye className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">请上传两个文档进行比对</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b bg-muted/30 shrink-0">
        <h3 className="font-semibold">文档差异分析</h3>
      </div>
      
      {/* 相似度概览 */}
      <Card className="mx-4 mt-4 mb-4 shrink-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">相似度评分</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <Progress value={diffResult.similarityScore} className="h-3" />
            </div>
            <span className="text-2xl font-bold">
              {diffResult.similarityScore}%
            </span>
          </div>
          <div className="flex justify-between mt-3 text-sm text-muted-foreground">
            <span>新增: {diffResult.addedCount} 行</span>
            <span>删除: {diffResult.removedCount} 行</span>
            <span>相同: {diffResult.unchangedCount} 行</span>
          </div>
        </CardContent>
      </Card>
      
      <Separator className="shrink-0" />
      
      {/* 差异清单 */}
      <ScrollArea className="flex-1 overflow-auto">
        <div className="p-4">
          <h4 className="font-medium mb-3 text-sm text-muted-foreground">
            差异详情 ({diffItems.length} 处)
          </h4>
          
          {diffItems.length === 0 ? (
            <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-sm">文档内容完全一致</span>
            </div>
          ) : (
            <div className="space-y-2">
              {diffItems.map((item, index) => (
                <div 
                  key={index}
                  className={cn(
                    "p-3 rounded-lg border cursor-pointer hover:shadow-md transition-all",
                    item.type === 'added' && "bg-green-50 border-green-200 dark:bg-green-950 dark:border-green-800",
                    item.type === 'removed' && "bg-red-50 border-red-200 dark:bg-red-950 dark:border-red-800",
                    selectedIndex === index && "ring-2 ring-primary"
                  )}
                  onClick={() => {
                    setSelectedIndex(index);
                    onJumpToLine(item.type === 'added' ? 'right' : 'left', item);
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Badge 
                        variant={item.type === 'added' ? 'default' : 'destructive'}
                        className="text-xs"
                      >
                        {item.type === 'added' ? '新增' : '删除'}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        第 {item.startLine}-{item.endLine} 行
                      </span>
                    </div>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      className="h-6 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToLine(item.type === 'added' ? 'right' : 'left', item);
                      }}
                    >
                      <ChevronRight className="h-3 w-3 mr-1" />
                      定位
                    </Button>
                  </div>
                  <div className={cn(
                    "text-sm font-mono whitespace-pre-wrap line-clamp-3",
                    item.type === 'added' && "text-green-700 dark:text-green-300",
                    item.type === 'removed' && "text-red-700 dark:text-red-300"
                  )}>
                    {item.value.slice(0, 150)}
                    {item.value.length > 150 && '...'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

// 主页面
export default function DocumentComparePage() {
  const [leftDoc, setLeftDoc] = useState<DocumentFile | null>(null);
  const [rightDoc, setRightDoc] = useState<DocumentFile | null>(null);
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [isSyncScroll, setIsSyncScroll] = useState(true);
  const [highlightedLeft, setHighlightedLeft] = useState<{ start: number; end: number; type: 'added' | 'removed' } | null>(null);
  const [highlightedRight, setHighlightedRight] = useState<{ start: number; end: number; type: 'added' | 'removed' } | null>(null);
  
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);

  // 当两个文档都加载后自动比对
  useEffect(() => {
    if (leftDoc && rightDoc) {
      const result = compareDocuments(leftDoc, rightDoc);
      setDiffResult(result);
      setHighlightedLeft(null);
      setHighlightedRight(null);
    } else {
      setDiffResult(null);
    }
  }, [leftDoc, rightDoc]);

  // 同步滚动
  const handleScroll = useCallback((side: 'left' | 'right') => {
    if (!isSyncScroll) return;
    
    const sourceRef = side === 'left' ? leftScrollRef : rightScrollRef;
    const targetRef = side === 'left' ? rightScrollRef : leftScrollRef;
    
    if (!sourceRef.current || !targetRef.current) return;
    
    const scrollArea = sourceRef.current.querySelector('[data-radix-scroll-area-viewport]');
    const targetScrollArea = targetRef.current.querySelector('[data-radix-scroll-area-viewport]');
    
    if (!scrollArea || !targetScrollArea) return;
    
    const maxScroll = scrollArea.scrollHeight - scrollArea.clientHeight;
    const targetMaxScroll = targetScrollArea.scrollHeight - targetScrollArea.clientHeight;
    
    if (maxScroll <= 0 || targetMaxScroll <= 0) return;
    
    const ratio = scrollArea.scrollTop / maxScroll;
    targetScrollArea.scrollTop = ratio * targetMaxScroll;
  }, [isSyncScroll]);

  // 交换文档
  const handleSwap = useCallback(() => {
    const temp = leftDoc;
    setLeftDoc(rightDoc);
    setRightDoc(temp);
    setHighlightedLeft(null);
    setHighlightedRight(null);
  }, [leftDoc, rightDoc]);

  // 清空文档
  const handleClear = useCallback(() => {
    setLeftDoc(null);
    setRightDoc(null);
    setDiffResult(null);
    setHighlightedLeft(null);
    setHighlightedRight(null);
  }, []);

  // 定位到差异行 - 改进版本
  const handleJumpToLine = useCallback((side: 'left' | 'right', diffItem: DiffItem) => {
    const ref = side === 'left' ? leftScrollRef : rightScrollRef;
    const setHighlight = side === 'left' ? setHighlightedLeft : setHighlightedRight;
    
    if (!ref.current) return;
    
    const scrollArea = ref.current.querySelector('[data-radix-scroll-area-viewport]');
    if (!scrollArea) return;
    
    // 设置高亮（只有 added 或 removed 类型才会触发此函数）
    if (diffItem.type === 'added' || diffItem.type === 'removed') {
      setHighlight({
        start: diffItem.startLine,
        end: diffItem.endLine,
        type: diffItem.type
      });
    }
    
    // 查找目标行元素
    const targetLine = scrollArea.querySelector(`#line-${diffItem.startLine}`);
    if (targetLine) {
      targetLine.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      // 如果没有找到行元素（Markdown 模式），则估算位置滚动
      const doc = side === 'left' ? leftDoc : rightDoc;
      if (doc) {
        const lineHeight = 20; // 估算每行高度
        const scrollTop = (diffItem.startLine - 5) * lineHeight;
        scrollArea.scrollTop = Math.max(0, scrollTop);
      }
    }
    
    // 3秒后清除高亮
    setTimeout(() => {
      setHighlight(null);
    }, 3000);
  }, [leftDoc, rightDoc]);

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      {/* 顶部工具栏 */}
      <header className="flex items-center justify-between px-6 py-3 border-b bg-card shrink-0">
        <div className="flex items-center gap-3">
          <File className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-semibold">文档比对工具</h1>
          <Badge variant="secondary" className="text-xs">
            PDF / Word / TXT / Markdown
          </Badge>
        </div>
        
        <div className="flex items-center gap-2">
          <Button 
            variant="outline"
            size="sm"
            onClick={() => setIsSyncScroll(!isSyncScroll)}
            className={cn(isSyncScroll && "border-primary")}
          >
            <Eye className="h-4 w-4 mr-1" />
            同步滚动
            {isSyncScroll && <CheckCircle2 className="h-3 w-3 ml-1 text-primary" />}
          </Button>
          
          <Button 
            variant="outline"
            size="sm"
            onClick={handleSwap}
            disabled={!leftDoc || !rightDoc}
          >
            <ArrowLeftRight className="h-4 w-4 mr-1" />
            交换文档
          </Button>
          
          <Button 
            variant="ghost"
            size="sm"
            onClick={handleClear}
            disabled={!leftDoc && !rightDoc}
          >
            <RefreshCw className="h-4 w-4 mr-1" />
            清空
          </Button>
        </div>
      </header>
      
      {/* 三分屏布局 */}
      <main className="flex-1 flex gap-0 overflow-hidden">
        {/* 左侧文档 */}
        <div className="flex-1 border-r overflow-hidden">
          <FileUploader 
            onFileLoaded={setLeftDoc}
            slot="left"
            docFile={leftDoc}
            scrollRef={leftScrollRef}
            highlightedLines={highlightedLeft}
            onScroll={() => handleScroll('left')}
          />
        </div>
        
        {/* 中间文档 */}
        <div className="flex-1 border-r overflow-hidden">
          <FileUploader 
            onFileLoaded={setRightDoc}
            slot="right"
            docFile={rightDoc}
            scrollRef={rightScrollRef}
            highlightedLines={highlightedRight}
            onScroll={() => handleScroll('right')}
          />
        </div>
        
        {/* 右侧差异面板 */}
        <div className="w-[320px] bg-card overflow-hidden shrink-0">
          <DiffPanel 
            diffResult={diffResult}
            onJumpToLine={handleJumpToLine}
            leftDoc={leftDoc}
            rightDoc={rightDoc}
          />
        </div>
      </main>
      
      {/* 状态栏 */}
      <footer className="px-6 py-2 border-t bg-muted/30 text-sm text-muted-foreground shrink-0">
        <div className="flex items-center justify-between">
          <span className="truncate">
            {leftDoc ? `文档1: ${leftDoc.name} (${leftDoc.lines.length} 行)` : '文档1: 未加载'}
          </span>
          <span className="shrink-0">
            {diffResult ? `相似度: ${diffResult.similarityScore}% | 差异: ${diffResult.items.filter(i => i.type !== 'unchanged').length} 处` : '等待比对'}
          </span>
          <span className="truncate">
            {rightDoc ? `文档2: ${rightDoc.name} (${rightDoc.lines.length} 行)` : '文档2: 未加载'}
          </span>
        </div>
      </footer>
    </div>
  );
}