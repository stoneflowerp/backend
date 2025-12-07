import * as XLSX from 'xlsx';

// ============================================
// TIPOS
// ============================================

export interface ClientData {
  name: string;
  email: string;
  phone: string;
  tipoPessoa: 'PF' | 'PJ';
  documento: string;
  razaoSocial: string;
  nomeFantasia: string;
  inscEstadual: string;
  notes: string;
  status: string;
  origem: string;
  segmento: string;
  dateOfBirth: string;
}

export interface ImportResult {
  rowNumber: number;
  data: ClientData;
  status: 'pending' | 'success' | 'error';
  message: string;
}

// ============================================
// DETECÇÃO AUTOMÁTICA
// ============================================

/**
 * Detecta o tipo de pessoa (PF ou PJ) baseado no documento
 * - PF: 11 dígitos (CPF)
 * - PJ: 14 dígitos (CNPJ)
 */
export const detectTipoPessoa = (documento: string): 'PF' | 'PJ' => {
  if (!documento) return 'PJ';
  const cleaned = documento.replace(/\D/g, '');
  return cleaned.length === 11 ? 'PF' : 'PJ';
};

/**
 * Extrai apenas números do telefone
 * Remove caracteres especiais
 */
export const extractPhone = (phone: string | number): string => {
  if (!phone) return '';
  const phoneStr = String(phone).replace(/[^0-9]/g, '');
  return phoneStr;
};

/**
 * Formata status para uppercase
 */
export const formatStatus = (status: string): string => {
  if (!status) return 'ATIVO';
  const normalized = status.toUpperCase();
  return normalized.includes('ATIVO') ? 'ATIVO' : 'INATIVO';
};

/**
 * Remove formatação de documento (CPF/CNPJ)
 */
export const cleanDocument = (documento: string): string => {
  if (!documento) return '';
  return String(documento).replace(/\D/g, '');
};

/**
 * Remove formatação de inscrição estadual
 */
export const cleanInscEstadual = (inscricao: string): string => {
  if (!inscricao) return '';
  return String(inscricao).replace(/\D/g, '');
};

// ============================================
// LEITURA E PARSE DE ARQUIVO
// ============================================

/**
 * Lê arquivo Excel e retorna array de objetos
 */
export const readExcelFile = async (file: File): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'array' });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(worksheet);
        resolve(rows);
      } catch (error) {
        reject(error);
      }
    };

    reader.onerror = () => reject(new Error('Erro ao ler arquivo'));
    reader.readAsArrayBuffer(file);
  });
};

/**
 * Mapeia uma linha do Excel para o formato do sistema
 */
export const mapRowToClient = (excelRow: any): ClientData => {
  const documento = String(excelRow['CPF ou CNPJ'] || '').trim();
  const tipoPessoa = detectTipoPessoa(documento);

  // Extrair email (pode ter múltiplos separados por ;)
  const emailRaw = (excelRow['E-mail corporativo'] || '').trim();
  const email = emailRaw.split(';')[0]?.trim() || '';

  // Extrair telefone (pode ter múltiplos separados por ;)
  const phoneRaw = excelRow['Telefone corporativo'];
  const phone = extractPhone((phoneRaw || '').toString().split(';')[0]);

  return {
    name: (excelRow['Nome'] || '').trim(),
    email,
    phone,
    tipoPessoa,
    documento: cleanDocument(documento),
    razaoSocial: (excelRow['Razão social'] || '').trim(),
    nomeFantasia: (excelRow['Código externo'] || '').trim(),
    inscEstadual: cleanInscEstadual(excelRow['Inscrição Estadual'] || ''),
    notes: (excelRow['Observação'] || '').trim(),
    status: formatStatus(excelRow['Status']),
    origem: 'OUTROS',
    segmento: (excelRow['Segmento'] || '').trim(),
    dateOfBirth: '',
  };
};

/**
 * Processa múltiplas linhas do Excel
 */
export const processExcelRows = async (file: File): Promise<ImportResult[]> => {
  const excelRows = await readExcelFile(file);

  return excelRows.map((row: any, index: number) => ({
    rowNumber: index + 2, // +2 pois começa em 1 e linha 1 é header
    data: mapRowToClient(row),
    status: 'pending' as const,
    message: '',
  }));
};

// ============================================
// VALIDAÇÃO
// ============================================

/**
 * Valida se um cliente tem todos os dados obrigatórios
 */
export const validateClient = (client: ClientData): string | null => {
  if (!client.name.trim()) {
    return 'Nome é obrigatório';
  }

  if (!client.documento.trim()) {
    return 'CPF/CNPJ é obrigatório';
  }

  if (client.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email)) {
    return `Email inválido: ${client.email}`;
  }

  if (client.phone && client.phone.length < 10) {
    return `Telefone inválido: ${client.phone}`;
  }

  if (client.tipoPessoa === 'PJ' && !client.razaoSocial.trim()) {
    return 'Razão social é obrigatória para PJ';
  }

  return null;
};

/**
 * Valida múltiplos clientes
 */
export const validateClients = (clients: ClientData[]): Map<number, string> => {
  const errors = new Map<number, string>();

  clients.forEach((client, index) => {
    const error = validateClient(client);
    if (error) {
      errors.set(index, error);
    }
  });

  return errors;
};

// ============================================
// GERAÇÃO DE TEMPLATE
// ============================================

/**
 * Gera um template Excel para download
 */
export const generateTemplate = () => {
  const template = [
    {
      'Nome': 'Exemplo Empresa LTDA',
      'E-mail corporativo': 'contato@exemplo.com',
      'Telefone corporativo': '(11) 3333-4444',
      'CPF ou CNPJ': '12.345.678/0001-90',
      'Razão social': 'Exemplo Empresa LTDA',
      'Segmento': 'Tecnologia',
      'Observação': 'Cliente de exemplo para teste',
      'Status': 'Ativo',
      'Inscrição Estadual': '123.456.789.012',
      'Código externo': 'EX001',
    },
    {
      'Nome': 'João da Silva',
      'E-mail corporativo': 'joao@pessoal.com',
      'Telefone corporativo': '(11) 99999-8888',
      'CPF ou CNPJ': '123.456.789-10',
      'Razão social': 'João da Silva',
      'Segmento': 'Comércio',
      'Observação': 'Pessoa Física - Importador',
      'Status': 'Ativo',
      'Inscrição Estadual': '',
      'Código externo': 'PF001',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(template);
  
  // Definir largura das colunas
  ws['!cols'] = [
    { wch: 25 },
    { wch: 25 },
    { wch: 18 },
    { wch: 20 },
    { wch: 25 },
    { wch: 15 },
    { wch: 30 },
    { wch: 12 },
    { wch: 20 },
    { wch: 15 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
  XLSX.writeFile(wb, 'template_clientes.xlsx');
};

// ============================================
// RELATÓRIO
// ============================================

/**
 * Calcula estatísticas de importação
 */
export interface ImportStatistics {
  total: number;
  success: number;
  error: number;
  pending: number;
  successRate: number;
}

export const calculateStatistics = (results: ImportResult[]): ImportStatistics => {
  const total = results.length;
  const success = results.filter((r) => r.status === 'success').length;
  const error = results.filter((r) => r.status === 'error').length;
  const pending = results.filter((r) => r.status === 'pending').length;
  const successRate = total > 0 ? Math.round((success / total) * 100) : 0;

  return {
    total,
    success,
    error,
    pending,
    successRate,
  };
};

/**
 * Agrupa erros por tipo
 */
export const groupErrorsByType = (results: ImportResult[]): Record<string, number> => {
  const grouped: Record<string, number> = {};

  results
    .filter((r) => r.status === 'error')
    .forEach((r) => {
      const errorType = r.message.split(':')[0];
      grouped[errorType] = (grouped[errorType] || 0) + 1;
    });

  return grouped;
};

// ============================================
// UTILITÁRIOS DE FORMATO
// ============================================

/**
 * Formata documento (CPF ou CNPJ) para exibição
 */
export const formatDocument = (doc: string, tipoPessoa: 'PF' | 'PJ'): string => {
  const cleaned = doc.replace(/\D/g, '');

  if (tipoPessoa === 'PF') {
    // CPF: 123.456.789-10
    return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  } else {
    // CNPJ: 12.345.678/0001-90
    return cleaned.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  }
};

/**
 * Formata telefone para exibição
 */
export const formatPhone = (phone: string): string => {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) {
    return cleaned.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }
  if (cleaned.length === 11) {
    return cleaned.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  }
  return phone;
};

/**
 * Converte ISO date para formato brasileiro
 */
export const formatDateBR = (date: string): string => {
  if (!date) return '-';
  try {
    const d = new Date(date);
    return d.toLocaleDateString('pt-BR');
  } catch {
    return date;
  }
};

// ============================================
// BATCH PROCESSING (para grandes volumes)
// ============================================

/**
 * Processa clientes em lotes para evitar sobrecarga
 * Útil para 1000+ clientes
 */
export interface BatchProcessingOptions {
  batchSize?: number;
  onProgress?: (current: number, total: number) => void;
  onBatchComplete?: (results: ImportResult[]) => void;
}

export async function processBatchClients(
  clients: ClientData[],
  processFn: (client: ClientData) => Promise<boolean>,
  options: BatchProcessingOptions = {}
): Promise<ImportResult[]> {
  const { batchSize = 10, onProgress, onBatchComplete } = options;
  const results: ImportResult[] = [];

  for (let i = 0; i < clients.length; i += batchSize) {
    const batch = clients.slice(i, i + batchSize);

    for (let j = 0; j < batch.length; j++) {
      const client = batch[j];
      const rowNumber = i + j + 2;

      try {
        const success = await processFn(client);

        results.push({
          rowNumber,
          data: client,
          status: success ? 'success' : 'error',
          message: success ? 'Importado com sucesso' : 'Erro desconhecido',
        });
      } catch (error: any) {
        results.push({
          rowNumber,
          data: client,
          status: 'error',
          message: error.message || 'Erro ao criar cliente',
        });
      }

      onProgress?.(i + j + 1, clients.length);
    }

    onBatchComplete?.(results.slice(-batchSize));
    // Pequena pausa entre lotes para não sobrecarregar API
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  return results;
}

// ============================================
// EXPORT
// ============================================

export const ImporterHelpers = {
  detectTipoPessoa,
  extractPhone,
  formatStatus,
  cleanDocument,
  cleanInscEstadual,
  readExcelFile,
  mapRowToClient,
  processExcelRows,
  validateClient,
  validateClients,
  generateTemplate,
  calculateStatistics,
  groupErrorsByType,
  formatDocument,
  formatPhone,
  formatDateBR,
  processBatchClients,
};

export default ImporterHelpers;