/* Icon set — LithosPOS back-office line icons (Lucide), exported under the
   names the pages already import. Each wrapper accepts the old Fluent props
   (`width`, `height`, `color`, `className`, `style`) so call sites keep working:
   an icon given only a `width` stays square instead of stretching. */
import type { ComponentType, SVGProps } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Calendar,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Database,
  Download,
  FileText,
  Gift,
  Grip,
  Keyboard,
  LayoutGrid,
  Link,
  Minus,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  ScanBarcode,
  ScanLine,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Trash2,
  TrendingUp,
  TriangleAlert,
  Upload,
  UserPlus,
  Users,
  WandSparkles,
  WifiOff,
  X,
  type LucideProps
} from 'lucide-react'

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: number | string }

function wrap(Icon: ComponentType<LucideProps>, strokeWidth = 2) {
  function Wrapped({ width, height, size, color, style, ...rest }: IconProps) {
    const s = size ?? width ?? height ?? 18
    // `color` must go through CSS, not the `stroke` attribute, otherwise it
    // wins over styles like `.item-tile svg { color: var(--ink-inverse) }`.
    return (
      <Icon
        size={s}
        strokeWidth={strokeWidth}
        aria-hidden
        {...(rest as LucideProps)}
        style={color ? { color: String(color), ...style } : style}
      />
    )
  }
  Wrapped.displayName = `Icon(${Icon.displayName || 'svg'})`
  return Wrapped
}

export const Add24Regular = wrap(Plus, 2.4)
export const Alert24Regular = wrap(TriangleAlert)
export const ArrowCounterclockwise24Regular = wrap(RotateCcw)
export const ArrowDownload24Regular = wrap(Download)
export const ArrowDownRight24Regular = wrap(ArrowDownRight, 2.6)
export const ArrowSync24Regular = wrap(RefreshCw)
export const ArrowUpload24Regular = wrap(Upload)
export const ArrowUpRight24Regular = wrap(ArrowUpRight, 2.6)
export const BarcodeScanner24Regular = wrap(ScanBarcode)
export const Box24Regular = wrap(Package, 1.9)
export const BuildingShop24Regular = wrap(Store, 1.9)
export const Calendar24Regular = wrap(Calendar, 1.9)
export const Cart24Regular = wrap(ShoppingCart, 1.9)
export const Checkmark24Regular = wrap(Check, 2.6)
export const ChevronDown24Regular = wrap(ChevronDown, 2.2)
export const ChevronRight24Regular = wrap(ChevronRight, 2.2)
export const Clock24Regular = wrap(Clock, 1.9)
export const Copy24Regular = wrap(Copy, 1.9)
export const DataBarVertical24Regular = wrap(ChartNoAxesColumn, 1.9)
export const Database24Regular = wrap(Database, 1.9)
export const DataTrending24Regular = wrap(TrendingUp)
export const Delete24Regular = wrap(Trash2, 1.9)
export const Dismiss24Regular = wrap(X, 2.2)
export const DocumentText24Regular = wrap(FileText, 1.9)
export const Edit24Regular = wrap(Pencil, 1.9)
export const Gift24Regular = wrap(Gift, 1.9)
export const GridDots24Regular = wrap(Grip, 1.9)
export const Home24Regular = wrap(LayoutGrid, 1.9)
export const Keyboard24Regular = wrap(Keyboard, 1.9)
export const Link24Regular = wrap(Link, 1.9)
export const Money24Regular = wrap(Banknote, 1.9)
export const Payment24Regular = wrap(CreditCard, 1.9)
export const People24Regular = wrap(Users, 1.9)
export const PersonAdd24Regular = wrap(UserPlus, 1.9)
export const Phone24Regular = wrap(Phone, 1.9)
export const Print24Regular = wrap(Printer, 1.9)
export const Receipt24Regular = wrap(Receipt, 1.9)
export const Save24Regular = wrap(Save, 1.9)
export const ScanCamera24Regular = wrap(ScanLine, 1.9)
export const Search24Regular = wrap(Search)
export const Settings24Regular = wrap(Settings, 1.9)
export const ShoppingBag24Regular = wrap(ShoppingBag, 1.9)
export const Sparkle24Regular = wrap(Sparkles, 1.9)
export const Star24Regular = wrap(Star, 1.9)
export const Subtract24Regular = wrap(Minus, 2.4)
export const TabInPrivate24Regular = wrap(Smartphone, 1.9)
export const Wand24Regular = wrap(WandSparkles, 1.9)
export const WifiOff24Regular = wrap(WifiOff)
