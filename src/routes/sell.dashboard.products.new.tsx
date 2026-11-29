import { createFileRoute } from "@tanstack/react-router";
import { SellerShell } from "@/components/seller/SellerShell";
import { ProductForm } from "@/components/seller/ProductForm";

export const Route = createFileRoute("/sell/dashboard/products/new")({
  component: AddProduct,
});

function AddProduct() {
  return (
    <SellerShell title="Add New Product">
      <ProductForm />
    </SellerShell>
  );
}
