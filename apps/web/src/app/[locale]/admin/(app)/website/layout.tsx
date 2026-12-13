import { WebsiteFrame } from "@/components/admin/cms/website-frame";

export default function WebsiteLayout({ children }: { children: React.ReactNode }) {
  return <WebsiteFrame>{children}</WebsiteFrame>;
}
