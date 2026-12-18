using System;
using System.Buffers;
using System.Collections.Generic;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Reflection.PortableExecutable;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading.Tasks;
using Iced.Intel;
using IntelDecoder = Iced.Intel.Decoder;

public sealed class SsdPagedPeDecompiler
{
    private const int FunctionsPerBatch = 2048;

    public struct FunctionBoundary
    {
        public int StartOffset;
        public int EndOffset;
        public ulong VirtualAddress;
    }

    public static void Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.Write("Nhập đường dẫn file (.exe / .dll / .sys) cần dịch ngược: ");
        string inputPath = Console.ReadLine()?.Trim('"') ?? "";

        if (!File.Exists(inputPath))
        {
            Console.WriteLine("Không tìm thấy file!");
            return;
        }

        string dir = Path.GetDirectoryName(inputPath) ?? ".";
        string fileName = Path.GetFileNameWithoutExtension(inputPath);
        string outputCpp = Path.Combine(dir, $"{fileName}_Decompiled.cpp");
        string tempSsdDir = Path.Combine(dir, "TempSsdSwap");

        Console.WriteLine("Đang tiến hành dịch ngược bằng chế độ SSD-Paged Zero-OOM...");
        var sw = System.Diagnostics.Stopwatch.StartNew();

        DecompileWithSsdPaging(inputPath, outputCpp, tempSsdDir);

        sw.Stop();
        if (Directory.Exists(tempSsdDir)) Directory.Delete(tempSsdDir, true);
        Console.WriteLine($"Hoàn tất sau {sw.Elapsed.TotalSeconds:F2} giây! File xuất ra tại:\n{outputCpp}");
    }

    public static void DecompileWithSsdPaging(string binaryPath, string outputCppPath, string ssdTempDir)
    {
        Directory.CreateDirectory(ssdTempDir);

        using var fs = new FileStream(binaryPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var peReader = new PEReader(fs);

        var peHeader = peReader.PEHeaders.PEHeader ?? throw new InvalidDataException("PE Header không hợp lệ.");
        bool is64Bit = peHeader.Magic == PEMagic.PE32Plus;
        int bitness = is64Bit ? 64 : 32;
        ulong imageBase = peHeader.ImageBase;

        var iatMap = ParseImportAddressTable(peReader, imageBase, is64Bit);
        using var mmf = MemoryMappedFile.CreateFromFile(binaryPath, FileMode.Open, null, 0, MemoryMappedFileAccess.Read);

        foreach (var section in peReader.PEHeaders.SectionHeaders)
        {
            if ((section.SectionCharacteristics & SectionCharacteristics.ContainsCode) != 0)
            {
                int rawDataOffset = section.PointerToRawData;
                int rawDataSize = section.SizeOfRawData;
                ulong sectionBaseRip = imageBase + (ulong)section.VirtualAddress;

                using var accessor = mmf.CreateViewAccessor(rawDataOffset, rawDataSize, MemoryMappedFileAccess.Read);
                var functions = ScanBoundariesFromSsd(accessor, rawDataSize, bitness, sectionBaseRip);

                using var outFs = new FileStream(outputCppPath, FileMode.Create, FileAccess.Write, FileShare.Read, 262144);
                using var finalWriter = new StreamWriter(outFs, Encoding.UTF8, 262144);

                finalWriter.WriteLine($"// Decompiled (SSD-Paged Zero-OOM Mode): {Path.GetFileName(binaryPath)}");
                finalWriter.WriteLine($"// Total APIs: {iatMap.Count} | Total Functions: {functions.Count}");
                finalWriter.WriteLine("#include <stdint.h>\n#include <windows.h>\n");

                ProcessBatchesToSsd(accessor, functions, bitness, iatMap, ssdTempDir, finalWriter);
                break;
            }
        }
    }

    private static List<FunctionBoundary> ScanBoundariesFromSsd(
        MemoryMappedViewAccessor accessor,
        int sectionSize,
        int bitness,
        ulong baseRip)
    {
        var startOffsets = new SortedSet<int> { 0 };
        var reader = new MemoryMappedCodeReader(accessor, 0, sectionSize);
        var decoder = IntelDecoder.Create(bitness, reader);
        decoder.IP = baseRip;

        ulong endRip = baseRip + (ulong)sectionSize;

        while (decoder.IP < endRip)
        {
            decoder.Decode(out var instr);
            if (instr.FlowControl == FlowControl.Call &&
               (instr.Op0Kind == OpKind.NearBranch64 || instr.Op0Kind == OpKind.NearBranch32))
            {
                ulong target = instr.NearBranchTarget;
                if (target >= baseRip && target < endRip)
                {
                    startOffsets.Add((int)(target - baseRip));
                }
            }
        }

        var offsetList = new List<int>(startOffsets);
        var boundaries = new List<FunctionBoundary>(offsetList.Count);

        for (int i = 0; i < offsetList.Count; i++)
        {
            int start = offsetList[i];
            int end = (i + 1 < offsetList.Count) ? offsetList[i + 1] : sectionSize;
            boundaries.Add(new FunctionBoundary
            {
                StartOffset = start,
                EndOffset = end,
                VirtualAddress = baseRip + (ulong)start
            });
        }

        return boundaries;
    }

    private static void ProcessBatchesToSsd(
        MemoryMappedViewAccessor accessor,
        List<FunctionBoundary> functions,
        int bitness,
        Dictionary<ulong, string> iatMap,
        string ssdTempDir,
        StreamWriter finalWriter)
    {
        int totalFunctions = functions.Count;

        for (int batchStart = 0; batchStart < totalFunctions; batchStart += FunctionsPerBatch)
        {
            int count = Math.Min(FunctionsPerBatch, totalFunctions - batchStart);
            var batchTempFiles = new string[count];

            Parallel.For(0, count, new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount }, i =>
            {
                var func = functions[batchStart + i];
                int len = func.EndOffset - func.StartOffset;
                if (len <= 0) return;

                byte[] rentedBuffer = ArrayPool<byte>.Shared.Rent(len);
                try
                {
                    accessor.ReadArray(func.StartOffset, rentedBuffer, 0, len);
                    string cppCode = LiftFunctionBlock(rentedBuffer, len, func, bitness, iatMap);

                    string partFile = Path.Combine(ssdTempDir, $"p_{batchStart + i}.part");
                    File.WriteAllText(partFile, cppCode, Encoding.UTF8);
                    batchTempFiles[i] = partFile;
                }
                finally
                {
                    ArrayPool<byte>.Shared.Return(rentedBuffer);
                }
            });

            for (int i = 0; i < count; i++)
            {
                string partFile = batchTempFiles[i];
                if (!string.IsNullOrEmpty(partFile) && File.Exists(partFile))
                {
                    finalWriter.WriteLine(File.ReadAllText(partFile, Encoding.UTF8));
                    File.Delete(partFile);
                }
            }

            finalWriter.Flush();
        }
    }

    private static string LiftFunctionBlock(
        byte[] codeBuffer,
        int length,
        FunctionBoundary func,
        int bitness,
        Dictionary<ulong, string> iatMap)
    {
        var reader = new ByteArrayCodeReader(codeBuffer, 0, length);
        var decoder = IntelDecoder.Create(bitness, reader);
        decoder.IP = func.VirtualAddress;

        var formatter = new NasmFormatter();
        var strOut = new StringOutput();
        var instructions = new List<Instruction>(Math.Min(length / 3, 4096));
        var jumpTargets = new HashSet<ulong>();

        ulong endRip = func.VirtualAddress + (ulong)length;

        while (decoder.IP < endRip)
        {
            decoder.Decode(out var instr);
            if (instr.IsInvalid) break;

            instructions.Add(instr);

            if ((instr.FlowControl == FlowControl.ConditionalBranch || instr.FlowControl == FlowControl.UnconditionalBranch) &&
                (instr.Op0Kind == OpKind.NearBranch64 || instr.Op0Kind == OpKind.NearBranch32))
            {
                ulong target = instr.NearBranchTarget;
                if (target >= func.VirtualAddress && target < endRip)
                {
                    jumpTargets.Add(target);
                }
            }

            if (instr.FlowControl == FlowControl.Return) break;
        }

        var sb = new StringBuilder(instructions.Count * 40);
        sb.AppendLine($"void __fastcall sub_{func.VirtualAddress:X}() {{");
        string lastFlag = "/* flag */";

        for (int i = 0; i < instructions.Count; i++)
        {
            var instr = instructions[i];
            if (jumpTargets.Contains(instr.IP)) sb.AppendLine($"label_{instr.IP:X}:");

            string op0 = instr.OpCount > 0 ? FormatOp(instr, 0, formatter, strOut) : string.Empty;
            string op1 = instr.OpCount > 1 ? FormatOp(instr, 1, formatter, strOut) : string.Empty;

            switch (instr.Mnemonic)
            {
                case Mnemonic.Mov:
                case Mnemonic.Movsx:
                case Mnemonic.Movzx:
                case Mnemonic.Lea:
                    sb.AppendLine($"    {op0} = {op1};");
                    break;
                case Mnemonic.Add:
                    sb.AppendLine($"    {op0} += {op1};");
                    break;
                case Mnemonic.Sub:
                    sb.AppendLine($"    {op0} -= {op1};");
                    break;
                case Mnemonic.Xor:
                    sb.AppendLine(op0 == op1 ? $"    {op0} = 0;" : $"    {op0} ^= {op1};");
                    break;
                case Mnemonic.Cmp:
                    lastFlag = $"({op0} - {op1})";
                    break;
                case Mnemonic.Test:
                    lastFlag = $"({op0} & {op1})";
                    break;
                case Mnemonic.Je:
                sb.AppendLine($"    if ({lastFlag} == 0) goto label_{instr.NearBranchTarget:X};");
break;
case Mnemonic.Jne:
sb.AppendLine($"    if ({lastFlag} != 0) goto label_{instr.NearBranchTarget:X};");
break;
case Mnemonic.Call:
ulong targetAddr = instr.IsIPRelativeMemoryOperand ? instr.IPRelativeMemoryAddress : instr.NearBranchTarget;
sb.AppendLine(iatMap.TryGetValue(targetAddr, out string? api)
? $"    {api}();"
: $"    sub_{targetAddr:X}();");
break;
case Mnemonic.Ret:
sb.AppendLine("    return;");
break;
default:
formatter.Format(instr, strOut);
sb.AppendLine($"    __asm {{ {strOut.ToStringAndReset()} }};");
break;
}
}
sb.AppendLine("}");
return sb.ToString();
}
[MethodImpl(MethodImplOptions.AggressiveInlining)]
private static string FormatOp(Instruction instr, int index, NasmFormatter formatter, StringOutput output)
{
formatter.FormatOperand(instr, output, index);
return output.ToStringAndReset();
}
private sealed class MemoryMappedCodeReader : CodeReader
{
private readonly MemoryMappedViewAccessor _accessor;
private readonly long _baseOffset;
private readonly long _length;
private long _position;
public MemoryMappedCodeReader(MemoryMappedViewAccessor accessor, long offset, long length)
{
_accessor = accessor;
_baseOffset = offset;
_length = length;
_position = 0;
}
public override int ReadByte()
{
if (_position >= _length) return -1;
byte b = _accessor.ReadByte(_baseOffset + _position);
_position++;
return b;
}
}
private static Dictionary<ulong, string> ParseImportAddressTable(PEReader peReader, ulong imageBase, bool is64Bit)
{
var iatMap = new Dictionary<ulong, string>();
var importDir = peReader.PEHeaders.PEHeader!.ImportTableDirectory;
if (importDir.Size <= 0) return iatMap;
var reader = peReader.GetSectionData(importDir.RelativeVirtualAddress).GetReader();
int entrySize = is64Bit ? 8 : 4;
while (reader.RemainingBytes >= 20)
{
int originalFirstThunk = reader.ReadInt32();
reader.ReadInt32();
reader.ReadInt32();
int nameRva = reader.ReadInt32();
int firstThunk = reader.ReadInt32();
if (nameRva == 0 && firstThunk == 0) break;
string dllName = ReadAsciiString(peReader, nameRva);
int lookupRva = originalFirstThunk != 0 ? originalFirstThunk : firstThunk;
if (lookupRva == 0) continue;
var thunkReader = peReader.GetSectionData(lookupRva).GetReader();
ulong currentIatVa = imageBase + (ulong)firstThunk;
while (thunkReader.RemainingBytes >= entrySize)
{
ulong thunkData = is64Bit ? thunkReader.ReadUInt64() : thunkReader.ReadUInt32();
if (thunkData == 0) break;
ulong ordinalFlag = is64Bit ? 0x8000000000000000UL : 0x80000000UL;
if ((thunkData & ordinalFlag) != 0)
{
iatMap[currentIatVa] = $"{dllName}::Ordinal_{thunkData & 0xFFFF}";
}
else
{
int hintNameRva = (int)(thunkData & 0x7FFFFFFF);
iatMap[currentIatVa] = $"{dllName}::{ReadAsciiString(peReader, hintNameRva + 2)}";
}
currentIatVa += (ulong)entrySize;
}
}
return iatMap;
}
    private static string ReadAsciiString(PEReader peReader, int rva)
    {
        byte[] buf = ArrayPool<byte>.Shared.Rent(256);
        try
        {
            var reader = peReader.GetSectionData(rva).GetReader();
            int idx = 0;
            while (reader.RemainingBytes > 0 && idx < 256)
            {
                byte b = reader.ReadByte();
                if (b == 0) break;
                buf[idx++] = b;
            }
            return Encoding.ASCII.GetString(buf, 0, idx);
        }
        catch
        {
            return "UnknownAPI";
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buf);
        }
    }
}

