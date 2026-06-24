'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  Eye
} from 'lucide-react';
import { cn } from '@/lib/utils';
import * as diff from 'diff';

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
  lineNumber?: number;
  similarity?: number;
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

// 文件解析函数
async function parseFile(file: File): Promise<DocumentFile> {
  const fileName = file.name.toLowerCase();
  let content = '';
  let fileType = '';

  if (fileName.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    content = await parsePDF(buffer);
    fileType = 'PDF';
  } else if (fileName.endsWith('.txt')) {
    content = await file.text();
    fileType = 'TXT';
  } else if (fileName.endsWith('.md') || fileName.endsWith('.markdown')) {
    content = await file.text();
    fileType = 'Markdown';
  } else {
    throw new Error('不支持的文件格式');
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

// 文档比对函数
function compareDocuments(doc1: DocumentFile, doc2: DocumentFile): DiffResult {
  const diffResult = diff.diffLines(doc1.content, doc2.content);
  
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;
  
  const items: DiffItem[] = diffResult.map((part) => {
    const lines = part.value.split('\n').filter(l => l.length > 0);
    
    if (part.added) {
      addedCount += lines.length;
      return { type: 'added', value: part.value, lineNumber: 0 };
    } else if (part.removed) {
      removedCount += lines.length;
      return { type: 'removed', value: part.value, lineNumber: 0 };
    } else {
      unchangedCount += lines.length;
      return { type: 'unchanged', value: part.value, lineNumber: 0 };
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

// 文件上传组件
function FileUploader({ 
  onFileLoaded, 
  slot,
  docFile 
}: { 
  onFileLoaded: (doc: DocumentFile) => void;
  slot: 'left' | 'right';
  docFile: DocumentFile | null;
}) {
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
        "relative h-full flex flex-col",
        isDragging && "bg-primary/5"
      )}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      {docFile ? (
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/30">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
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
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              <Button 
                variant="ghost" 
                size="sm"
                className="h-7"
                asChild
              >
                <a 
                  href="#" 
                  onClick={(e) => {
                    e.preventDefault();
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
                </a>
              </Button>
            </div>
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4 font-mono text-sm whitespace-pre-wrap leading-relaxed">
              {docFile.content}
            </div>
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
                  支持 PDF、TXT、Markdown 格式
                </p>
              </div>
            </div>
          )}
        </div>
      )}
      
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.markdown"
        className="hidden"
        onChange={handleInputChange}
      />
    </div>
  );
}

// 差异清单组件
function DiffPanel({ 
  diffResult, 
  onJumpToLine,
  leftDoc,
  rightDoc
}: { 
  diffResult: DiffResult | null;
  onJumpToLine: (side: 'left' | 'right', lineIndex: number) => void;
  leftDoc: DocumentFile | null;
  rightDoc: DocumentFile | null;
}) {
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
    <div className="h-full flex flex-col">
      <div className="px-4 py-3 border-b bg-muted/30">
        <h3 className="font-semibold">文档差异分析</h3>
      </div>
      
      {/* 相似度概览 */}
      <Card className="mx-4 mt-4 mb-4">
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
      
      <Separator />
      
      {/* 差异清单 */}
      <ScrollArea className="flex-1">
        <div className="p-4">
          <h4 className="font-medium mb-3 text-sm text-muted-foreground">
            差异详情 ({diffResult.items.filter(i => i.type !== 'unchanged').length} 处)
          </h4>
          
          {diffResult.items.filter(item => item.type !== 'unchanged').length === 0 ? (
            <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-sm">文档内容完全一致</span>
            </div>
          ) : (
            <div className="space-y-2">
              {diffResult.items
                .filter(item => item.type !== 'unchanged')
                .map((item, index) => (
                  <div 
                    key={index}
                    className={cn(
                      "p-3 rounded-lg border cursor-pointer hover:shadow-md transition-shadow",
                      item.type === 'added' && "bg-green-50 border-green-200 dark:bg-green-950 dark:border-green-800",
                      item.type === 'removed' && "bg-red-50 border-red-200 dark:bg-red-950 dark:border-red-800"
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <Badge 
                        variant={item.type === 'added' ? 'default' : 'destructive'}
                        className="text-xs"
                      >
                        {item.type === 'added' ? '新增' : '删除'}
                      </Badge>
                      <Button 
                        variant="ghost" 
                        size="sm"
                        className="h-6 text-xs"
                        onClick={() => onJumpToLine(
                          item.type === 'added' ? 'right' : 'left',
                          index
                        )}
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
                      {item.value.slice(0, 100)}...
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
  
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const [activeScroll, setActiveScroll] = useState<'left' | 'right' | null>(null);

  // 当两个文档都加载后自动比对
  useEffect(() => {
    if (leftDoc && rightDoc) {
      const result = compareDocuments(leftDoc, rightDoc);
      setDiffResult(result);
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
    
    const ratio = scrollArea.scrollTop / (scrollArea.scrollHeight - scrollArea.clientHeight);
    const targetScroll = ratio * (targetScrollArea.scrollHeight - targetScrollArea.clientHeight);
    
    targetScrollArea.scrollTop = targetScroll;
  }, [isSyncScroll]);

  // 交换文档
  const handleSwap = useCallback(() => {
    const temp = leftDoc;
    setLeftDoc(rightDoc);
    setRightDoc(temp);
  }, [leftDoc, rightDoc]);

  // 清空文档
  const handleClear = useCallback(() => {
    setLeftDoc(null);
    setRightDoc(null);
    setDiffResult(null);
  }, []);

  // 定位到差异行
  const handleJumpToLine = useCallback((side: 'left' | 'right', lineIndex: number) => {
    const ref = side === 'left' ? leftScrollRef : rightScrollRef;
    if (!ref.current) return;
    
    const scrollArea = ref.current.querySelector('[data-radix-scroll-area-viewport]');
    if (!scrollArea) return;
    
    // 简化：滚动到顶部附近
    scrollArea.scrollTop = lineIndex * 20; // 估算每行高度
  }, []);

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* 顶部工具栏 */}
      <header className="flex items-center justify-between px-6 py-3 border-b bg-card">
        <div className="flex items-center gap-3">
          <File className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-semibold">文档比对工具</h1>
          <Badge variant="secondary" className="text-xs">
            PDF / TXT / Markdown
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
        <div 
          className="flex-1 border-r"
          ref={leftScrollRef}
          onScroll={() => handleScroll('left')}
        >
          <FileUploader 
            onFileLoaded={setLeftDoc}
            slot="left"
            docFile={leftDoc}
          />
        </div>
        
        {/* 中间文档 */}
        <div 
          className="flex-1 border-r"
          ref={rightScrollRef}
          onScroll={() => handleScroll('right')}
        >
          <FileUploader 
            onFileLoaded={setRightDoc}
            slot="right"
            docFile={rightDoc}
          />
        </div>
        
        {/* 右侧差异面板 */}
        <div className="w-[320px] bg-card">
          <DiffPanel 
            diffResult={diffResult}
            onJumpToLine={handleJumpToLine}
            leftDoc={leftDoc}
            rightDoc={rightDoc}
          />
        </div>
      </main>
      
      {/* 状态栏 */}
      <footer className="px-6 py-2 border-t bg-muted/30 text-sm text-muted-foreground">
        <div className="flex items-center justify-between">
          <span>
            {leftDoc ? `文档1: ${leftDoc.name} (${leftDoc.lines.length} 行)` : '文档1: 未加载'}
          </span>
          <span>
            {diffResult ? `相似度: ${diffResult.similarityScore}% | 差异: ${diffResult.items.filter(i => i.type !== 'unchanged').length} 处` : '等待比对'}
          </span>
          <span>
            {rightDoc ? `文档2: ${rightDoc.name} (${rightDoc.lines.length} 行)` : '文档2: 未加载'}
          </span>
        </div>
      </footer>
    </div>
  );
}