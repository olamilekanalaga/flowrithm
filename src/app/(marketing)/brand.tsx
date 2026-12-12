import Image from "next/image";
import Link from "next/link";
import styles from "./marketing.module.css";

export function MarketingBrand() {
  return (
    <Link className={styles.brand} href="/" aria-label="Flowgrithm home">
      <Image src="/icons/flowgrithm-192.png" width={30} height={30} alt="" unoptimized />
      <span>Flowgrithm</span>
    </Link>
  );
}
