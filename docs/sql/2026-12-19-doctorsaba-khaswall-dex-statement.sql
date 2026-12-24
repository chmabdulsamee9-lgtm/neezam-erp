-- 2026-12-19 DoctorSaba + KhasWall.com: DEX statements set to DEX's own statement file
-- (Export_Package_Overview_Statement_20261218_1953.xlsx, warehouse DR GLOW, same DEX account as DR GLOW).
-- 1) Each store's own DEX rate card = DEX's real rates: Lahore (Local) 95, rest of Punjab 140, every other region 150,
--    no extra weight fee, no fuel, VAT 16% on the fee, income tax 2% + sales tax 2% on COD.
--    Before this both stores used the old default card (70/110/125).
begin;
delete from courier_rates where courier='dex' and store_id in ('03535442-2d5d-4da7-b24c-876e1e52ef57','b7a54bc3-e89a-464f-9dcb-4f8e7189e417');
insert into courier_rates (store_id, courier, region, base_fee, extra_half_kg, fuel_pct, vat_pct, income_tax_pct, sales_tax_pct) values
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Local',95,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Punjab',140,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Sindh',150,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Khyber Pakhtunkhwa',150,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Balochistan',150,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Islamabad',150,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Azad Kashmir',150,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Gilgit-Baltistan',150,0,0,16,2,2),
('03535442-2d5d-4da7-b24c-876e1e52ef57','dex','Federally Administered Tribal Areas',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Local',95,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Punjab',140,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Sindh',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Khyber Pakhtunkhwa',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Balochistan',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Islamabad',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Azad Kashmir',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Gilgit-Baltistan',150,0,0,16,2,2),
('b7a54bc3-e89a-464f-9dcb-4f8e7189e417','dex','Federally Administered Tribal Areas',150,0,0,16,2,2);
-- 2) Delivered/Returned parcels that DEX billed but had no delivered_at / return_success_at in eNeezam, so they were
--    missing from every DEX statement. Filled (only where still empty) with DEX's Final Status Date (PKT), or the last
--    day of DEX's statement period when DEX's date falls outside it.
update order_statuses set delivered_at='2026-10-27 12:26:10+05' where id='90401a42-b1de-4b0e-8247-abe291965db1' and delivered_at is null; -- DS PK-DEX214345864
update order_statuses set delivered_at='2026-10-27 15:00:06+05' where id='edcb7ac4-5674-441d-b752-d7b8fa779620' and delivered_at is null; -- DS PK-DEX214345860
update order_statuses set delivered_at='2026-10-28 12:00:00+05' where id='9408bc44-2ed0-4c6a-8696-65eb9484f847' and delivered_at is null; -- DS PK-DEX214345740
update order_statuses set delivered_at='2026-10-26 15:51:50+05' where id='695cefb2-30e4-46b0-8aef-aa60b01835a4' and delivered_at is null; -- DS PK-DEX214322917
update order_statuses set delivered_at='2026-10-27 10:57:42+05' where id='b9a315b9-71cc-4c2a-8696-91c98b590394' and delivered_at is null; -- DS PK-DEX214322915
update order_statuses set delivered_at='2026-10-26 14:59:50+05' where id='04df3e3a-e960-4582-85a6-07d88160b445' and delivered_at is null; -- DS PK-DEX214322864
update order_statuses set delivered_at='2026-10-27 15:39:35+05' where id='884e0a0a-e0fc-4ee6-905a-e896978ce0df' and delivered_at is null; -- DS PK-DEX214251448
update order_statuses set delivered_at='2026-10-27 14:27:26+05' where id='4ea44be9-b430-4049-babc-8355acb63d8b' and delivered_at is null; -- DS PK-DEX214236682
update order_statuses set delivered_at='2026-10-28 02:57:43+05' where id='24705dae-32d8-4b9d-913b-5bff0e115d3a' and delivered_at is null; -- DS PK-DEX214236657
update order_statuses set delivered_at='2026-10-27 13:59:19+05' where id='2265b105-8eb4-4ab6-912a-fe97e11e91bd' and delivered_at is null; -- DS PK-DEX214236647
update order_statuses set delivered_at='2026-10-28 03:01:27+05' where id='65aeb903-60f3-4ef0-9da2-8aa39cc0140c' and delivered_at is null; -- DS PK-DEX214236620
update order_statuses set delivered_at='2026-10-26 18:09:47+05' where id='73db7448-fd85-4808-abf2-7b56fb2505b7' and delivered_at is null; -- DS PK-DEX214236616
update order_statuses set delivered_at='2026-10-27 22:27:01+05' where id='1e7fcd06-e87d-463c-8bd2-e26aad45a549' and delivered_at is null; -- DS PK-DEX214236578
update order_statuses set delivered_at='2026-10-27 22:27:01+05' where id='c903b417-2069-47c6-bc8b-3dbe502e6eb8' and delivered_at is null; -- DS PK-DEX214236531
update order_statuses set delivered_at='2026-10-26 16:52:54+05' where id='49445af6-dd3c-4dc2-a962-219e1ef66508' and delivered_at is null; -- DS PK-DEX214236528
update order_statuses set delivered_at='2026-10-27 14:54:28+05' where id='e6c5a5a5-0b99-43ae-8a22-56df1e6bff59' and delivered_at is null; -- DS PK-DEX214160227
update order_statuses set delivered_at='2026-10-28 12:00:00+05' where id='7c3508b5-7f04-4a60-aca8-17623fea9145' and delivered_at is null; -- DS PK-DEX214132796
update order_statuses set delivered_at='2026-10-27 11:54:41+05' where id='5be4049d-e090-44d4-bf76-e1dc1c1a2a5b' and delivered_at is null; -- DS PK-DEX213969892
update order_statuses set delivered_at='2026-10-26 15:10:34+05' where id='d77d1820-6ff2-493b-be78-f13fba693534' and delivered_at is null; -- DS PK-DEX213969844
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='a1bb841a-4727-4496-ad7c-cf7d779abd5d' and return_success_at is null; -- DS PK-DEX213879343
update order_statuses set return_success_at='2026-10-26 18:41:37+05' where id='764b607d-26c2-48fe-8126-d33cd83189d5' and return_success_at is null; -- DS PK-DEX213834188
update order_statuses set delivered_at='2026-10-26 10:40:57+05' where id='addb3f07-1739-44d2-aed6-289945df62ee' and delivered_at is null; -- DS PK-DEX213834035
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='89a3145e-344a-4234-a4b3-37b623736132' and return_success_at is null; -- DS PK-DEX213833898
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='bf8741ba-6c54-4c6a-88ea-399998ab3683' and return_success_at is null; -- DS PK-DEX213697381
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='f04e8c37-6e7f-4524-a8b9-6a91afa0d601' and return_success_at is null; -- DS PK-DEX213697341
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='9918c13a-1746-4b3e-b9f2-a1dfa212c2c3' and return_success_at is null; -- DS PK-DEX213697338
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='a106ab49-e620-430b-bb20-f1ca1272524d' and return_success_at is null; -- DS PK-DEX213597882
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='7bef51fc-dff7-4088-8827-d3cb3d0fd1d4' and return_success_at is null; -- DS PK-DEX213497680
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='5742eafa-5202-4de9-8b8a-07207db51464' and return_success_at is null; -- DS PK-DEX212751834
update order_statuses set delivered_at='2026-10-26 20:51:12+05' where id='b82ed388-602a-46b6-ac37-9605e59f8cf3' and delivered_at is null; -- DS 9016423186
update order_statuses set return_success_at='2026-10-26 22:28:00+05' where id='8170bcab-3f24-43f5-b52c-bd3629a85bda' and return_success_at is null; -- DS 9016055896
update order_statuses set delivered_at='2026-10-28 12:00:00+05' where id='86abcc21-07b6-44c8-a638-f00918281ab1' and delivered_at is null; -- DS 779264334216
update order_statuses set delivered_at='2026-10-26 15:52:25+05' where id='18a18d72-2414-4475-888c-7d9a37d859a8' and delivered_at is null; -- DS 779264327903
update order_statuses set delivered_at='2026-10-27 22:27:10+05' where id='13a17c68-5eea-45e4-bc13-d4686d8c1b72' and delivered_at is null; -- DS 779264325900
update order_statuses set delivered_at='2026-10-26 13:48:52+05' where id='a9543087-400f-4b4e-bae8-8dc021825e49' and delivered_at is null; -- DS 779264315762
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='9c0ed343-da0e-4d3d-92a6-bbc5504cb207' and return_success_at is null; -- DS 779264297016
update order_statuses set return_success_at='2026-10-28 12:00:00+05' where id='ad753d97-99a0-424e-baac-9f15506a6851' and return_success_at is null; -- DS 779264293357
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='baa63c63-5384-4075-86cb-58af6ba8043b' and return_success_at is null; -- DS 779264278087
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='e5b95546-bdad-4e3f-a61e-6599d7863a58' and return_success_at is null; -- DS 779264235248
update order_statuses set return_success_at='2026-10-26 18:41:36+05' where id='a7ccd49d-b989-45cc-9f85-06f8958f231e' and return_success_at is null; -- KW 779264219749
update order_statuses set delivered_at='2026-10-27 23:08:25+05' where id='9ba9353a-27a6-4995-b341-185b26f734be' and delivered_at is null; -- DS 547306415204334
update order_statuses set delivered_at='2026-10-27 22:27:10+05' where id='85f51cbb-8658-42f1-934d-b994d7bb34bc' and delivered_at is null; -- DS 547306415201016
update order_statuses set delivered_at='2026-10-28 12:00:00+05' where id='b79c94dd-5e33-4343-b00f-cc4c180a7279' and delivered_at is null; -- DS 547306415201013
update order_statuses set delivered_at='2026-10-26 11:48:31+05' where id='96ce8b1c-fb41-40b0-94bd-70b4112d627b' and delivered_at is null; -- DS 547306415201011
update order_statuses set delivered_at='2026-10-26 17:11:41+05' where id='1906fe88-678f-4125-b01e-42b15ada2028' and delivered_at is null; -- DS 547306415190801
update order_statuses set delivered_at='2026-10-25 12:00:00+05' where id='3a6705ce-68b6-4324-8acc-67ce920a97c5' and delivered_at is null; -- DS PK-DEX214236609
update order_statuses set delivered_at='2026-10-25 11:26:44+05' where id='6974f57f-5605-40db-98ee-a38470539d72' and delivered_at is null; -- DS PK-DEX214236583
update order_statuses set delivered_at='2026-10-25 12:00:00+05' where id='c4d09388-b714-4724-b80a-027aca4aaee5' and delivered_at is null; -- DS PK-DEX214160152
update order_statuses set delivered_at='2026-10-25 19:20:05+05' where id='de7a3038-ade2-4470-9be2-b318d5a294d9' and delivered_at is null; -- DS PK-DEX213969940
update order_statuses set delivered_at='2026-10-25 10:04:57+05' where id='f5d9bcef-11ca-49f3-a682-acddd27d0399' and delivered_at is null; -- DS PK-DEX213935365
update order_statuses set delivered_at='2026-10-25 17:55:39+05' where id='c0b7fd8e-a611-46c2-a13f-86ed79632ae9' and delivered_at is null; -- DS PK-DEX213935332
update order_statuses set delivered_at='2026-10-25 13:47:06+05' where id='0ef71dfd-de10-46c4-b4c9-ce38f6fea0d6' and delivered_at is null; -- DS PK-DEX213669426
update order_statuses set delivered_at='2026-10-25 14:46:51+05' where id='e3531063-2f0c-47aa-a57b-046dd1095164' and delivered_at is null; -- DS 779264319840
update order_statuses set return_success_at='2026-09-07 18:46:44+05' where id='3ac65525-25b7-443d-ae92-d60b3c067168' and return_success_at is null; -- KW 2233105797
update order_statuses set return_success_at='2026-09-02 18:55:46+05' where id='aa64f34e-e8bd-4cf1-bbbb-db4b1189dc38' and return_success_at is null; -- KW 9015790788
update order_statuses set return_success_at='2026-08-30 12:00:00+05' where id='9f428b7b-60a7-4da1-a194-81795d6ffc3b' and return_success_at is null; -- KW PK-DEX205823354
update order_statuses set return_success_at='2026-08-20 19:12:05+05' where id='4375747e-3e78-4542-849a-8bd8dc2e2626' and return_success_at is null; -- KW PK-DEX205823355
update order_statuses set return_success_at='2026-08-20 19:12:15+05' where id='e03b7108-a436-40d2-a290-28c92ca071b6' and return_success_at is null; -- KW 779263929066
update order_statuses set return_success_at='2026-08-19 18:48:04+05' where id='c10524cf-5f35-475a-9e20-90e0981b5ce0' and return_success_at is null; -- KW PK-DEX205464039
update order_statuses set return_success_at='2026-08-18 19:26:15+05' where id='404d9e8b-0a0d-4132-9a84-a6dac9fbfb8e' and return_success_at is null; -- KW 9015770620
update order_statuses set return_success_at='2026-08-18 19:26:15+05' where id='a5982762-763b-42c1-942d-263dce4b8a50' and return_success_at is null; -- KW 547306414884043
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='bc88ed64-4d8f-4263-828c-e46bba8b06ff' and return_success_at is null; -- KW PK-DEX205823313
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='a78838f6-1413-4f45-83f6-c534fa1c2e9f' and return_success_at is null; -- KW PK-DEX205823244
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='993a7ae7-f38d-4dd7-8a91-1c70823ce743' and return_success_at is null; -- KW PK-DEX205464125
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='50a6b7f2-c506-4710-81fb-3dfd2b52244f' and return_success_at is null; -- KW 9015794209
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='be5a84a3-51b7-40e2-8387-86ccf3fc10bb' and return_success_at is null; -- KW 9015794205
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='a9d84464-04e3-42f3-99f5-cfe50f02f8ff' and return_success_at is null; -- KW 9015764211
update order_statuses set return_success_at='2026-08-13 18:49:01+05' where id='5d0b77b8-ed00-42d7-95ba-38aeddfebb37' and return_success_at is null; -- KW 779263898875
update order_statuses set delivered_at='2026-08-11 16:49:39+05' where id='c0ebaafe-3307-43eb-b046-b3cbe8762694' and delivered_at is null; -- KW PK-DEX205922642
update order_statuses set delivered_at='2026-08-10 15:51:00+05' where id='90514f3c-da51-452f-baf9-b0b2b90bc970' and delivered_at is null; -- KW 9015794201
update order_statuses set delivered_at='2026-08-09 15:18:30+05' where id='15ccd111-d8eb-41f9-91f5-3c36db9dd290' and delivered_at is null; -- KW PK-DEX206148107
update order_statuses set delivered_at='2026-08-09 12:00:33+05' where id='e842b504-85ad-4a41-8d95-952aa372e7fd' and delivered_at is null; -- KW 9015790789
update order_statuses set delivered_at='2026-08-08 21:48:19+05' where id='577f0975-6188-4bef-91db-012f70c34649' and delivered_at is null; -- KW 779263925839
update order_statuses set delivered_at='2026-07-31 18:11:31+05' where id='9ba43f72-4422-4f04-aae7-cc720e80cafb' and delivered_at is null; -- KW 2233093800
commit;
select s.store_name, count(*) rows from courier_rates c join stores s on s.id=c.store_id where c.courier='dex' and c.store_id in ('03535442-2d5d-4da7-b24c-876e1e52ef57','b7a54bc3-e89a-464f-9dcb-4f8e7189e417') group by 1;

-- 3) Parcels with no province in eNeezam: province taken from DEX's statement (only where still empty). Where DEX
--    charged the Lahore (Local) fee 95 and the city is empty, the city is set to Lahore.
update order_statuses set matched_province='Balochistan' where id='bc78dfb3-4330-46f6-9a13-808a43f570c4' and coalesce(matched_province,'')=''; -- DS 9016031732 DEX fee 150
update order_statuses set matched_province='Azad Kashmir' where id='7c1ecae1-a9b5-4cc9-a6e8-f0ea711210ed' and coalesce(matched_province,'')=''; -- DS 9016048820 DEX fee 150
update order_statuses set matched_province='Punjab' where id='2e4ab09a-f4ff-4e49-82a2-19bc87078b7a' and coalesce(matched_province,'')=''; -- DS PK-DEX210215126 DEX fee 140
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='332cbf6a-85bc-493b-8e43-c6df71f68452' and coalesce(matched_province,'')=''; -- DS PK-DEX207180547 DEX fee 95
update order_statuses set matched_province='Sindh' where id='0bd941bd-8137-4946-ba61-9757aa4509c9' and coalesce(matched_province,'')=''; -- DS PK-DEX210215212 DEX fee 150
update order_statuses set matched_province='Punjab' where id='764ac2eb-0ea2-48a1-bb5b-d432ff7d8e9a' and coalesce(matched_province,'')=''; -- DS PK-DEX209071747 DEX fee 140
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='4c9d67c1-9e93-4371-baa2-62768ec628e6' and coalesce(matched_province,'')=''; -- DS PK-DEX210109018 DEX fee 95
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='b7dcf1c2-23a6-4e28-bff3-e5e592595945' and coalesce(matched_province,'')=''; -- DS PK-DEX207180729 DEX fee 95
update order_statuses set matched_province='Sindh' where id='3ac65525-25b7-443d-ae92-d60b3c067168' and coalesce(matched_province,'')=''; -- KW 2233105797 DEX fee 150
update order_statuses set matched_province='Punjab' where id='aa64f34e-e8bd-4cf1-bbbb-db4b1189dc38' and coalesce(matched_province,'')=''; -- KW 9015790788 DEX fee 140
update order_statuses set matched_province='Sindh' where id='9f428b7b-60a7-4da1-a194-81795d6ffc3b' and coalesce(matched_province,'')=''; -- KW PK-DEX205823354 DEX fee 150
update order_statuses set matched_province='Sindh' where id='4375747e-3e78-4542-849a-8bd8dc2e2626' and coalesce(matched_province,'')=''; -- KW PK-DEX205823355 DEX fee 150
update order_statuses set matched_province='Punjab' where id='e03b7108-a436-40d2-a290-28c92ca071b6' and coalesce(matched_province,'')=''; -- KW 779263929066 DEX fee 140
update order_statuses set matched_province='Punjab' where id='c10524cf-5f35-475a-9e20-90e0981b5ce0' and coalesce(matched_province,'')=''; -- KW PK-DEX205464039 DEX fee 140
update order_statuses set matched_province='Balochistan' where id='404d9e8b-0a0d-4132-9a84-a6dac9fbfb8e' and coalesce(matched_province,'')=''; -- KW 9015770620 DEX fee 150
update order_statuses set matched_province='Sindh' where id='a5982762-763b-42c1-942d-263dce4b8a50' and coalesce(matched_province,'')=''; -- KW 547306414884043 DEX fee 150
update order_statuses set matched_province='Sindh' where id='bc88ed64-4d8f-4263-828c-e46bba8b06ff' and coalesce(matched_province,'')=''; -- KW PK-DEX205823313 DEX fee 150
update order_statuses set matched_province='Punjab' where id='a78838f6-1413-4f45-83f6-c534fa1c2e9f' and coalesce(matched_province,'')=''; -- KW PK-DEX205823244 DEX fee 140
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='993a7ae7-f38d-4dd7-8a91-1c70823ce743' and coalesce(matched_province,'')=''; -- KW PK-DEX205464125 DEX fee 95
update order_statuses set matched_province='Punjab' where id='50a6b7f2-c506-4710-81fb-3dfd2b52244f' and coalesce(matched_province,'')=''; -- KW 9015794209 DEX fee 140
update order_statuses set matched_province='Punjab' where id='be5a84a3-51b7-40e2-8387-86ccf3fc10bb' and coalesce(matched_province,'')=''; -- KW 9015794205 DEX fee 140
update order_statuses set matched_province='Punjab' where id='a9d84464-04e3-42f3-99f5-cfe50f02f8ff' and coalesce(matched_province,'')=''; -- KW 9015764211 DEX fee 140
update order_statuses set matched_province='Punjab' where id='5d0b77b8-ed00-42d7-95ba-38aeddfebb37' and coalesce(matched_province,'')=''; -- KW 779263898875 DEX fee 140
update order_statuses set matched_province='Punjab' where id='90514f3c-da51-452f-baf9-b0b2b90bc970' and coalesce(matched_province,'')=''; -- KW 9015794201 DEX fee 140
update order_statuses set matched_province='Punjab' where id='3b9e136d-e32b-4458-8735-7c170ec07606' and coalesce(matched_province,'')=''; -- KW PK-DEX205922664 DEX fee 140
update order_statuses set matched_province='Sindh' where id='185c9337-e49d-4944-8930-d71279104824' and coalesce(matched_province,'')=''; -- KW PK-DEX205375893 DEX fee 150
update order_statuses set matched_province='Sindh' where id='f5ef0b04-d5dd-4fac-9d28-3778e390293b' and coalesce(matched_province,'')=''; -- KW PK-DEX205137875 DEX fee 150
update order_statuses set matched_province='Punjab' where id='e842b504-85ad-4a41-8d95-952aa372e7fd' and coalesce(matched_province,'')=''; -- KW 9015790789 DEX fee 140
update order_statuses set matched_province='Khyber Pakhtunkhwa' where id='b757e405-a3c3-45a0-88b9-fd35a76229e4' and coalesce(matched_province,'')=''; -- KW 9015781450 DEX fee 150
update order_statuses set matched_province='Punjab' where id='e2bc5a3b-1e4c-45ec-aca5-87b03358da69' and coalesce(matched_province,'')=''; -- KW 9015764228 DEX fee 140
update order_statuses set matched_province='Punjab' where id='d6f57975-f6aa-4b67-83c8-b2542db08ae6' and coalesce(matched_province,'')=''; -- KW 779930090416 DEX fee 140
update order_statuses set matched_province='Punjab' where id='766302ae-8031-464c-bcb9-0a3cba441a55' and coalesce(matched_province,'')=''; -- KW 779930088787 DEX fee 140
update order_statuses set matched_province='Punjab' where id='577f0975-6188-4bef-91db-012f70c34649' and coalesce(matched_province,'')=''; -- KW 779263925839 DEX fee 140
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='039828a5-405c-4abd-aaae-f3b518f23fa0' and coalesce(matched_province,'')=''; -- KW PK-DEX205554723 DEX fee 95
update order_statuses set matched_province='Sindh' where id='8ee9aec2-9851-4eef-8aa1-273b6f28761b' and coalesce(matched_province,'')=''; -- KW PK-DEX205554685 DEX fee 150
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='e7ab882a-be74-4d4d-b5b2-dbae509c1572' and coalesce(matched_province,'')=''; -- KW PK-DEX205464126 DEX fee 95
update order_statuses set matched_province='Sindh' where id='d8fa4457-9404-44c5-8944-6fc788705940' and coalesce(matched_province,'')=''; -- KW PK-DEX205464037 DEX fee 150
update order_statuses set matched_province='Punjab' where id='4611d10f-bd85-4be3-b754-660d772d9f1e' and coalesce(matched_province,'')=''; -- KW PK-DEX205137876 DEX fee 140
update order_statuses set matched_province='Punjab' where id='8dd3ae59-2ec7-46f5-aaa0-82657cd0716c' and coalesce(matched_province,'')=''; -- KW 9015772834 DEX fee 140
update order_statuses set matched_province='Punjab' where id='60343db2-fb0c-4664-a0c7-854ff9cc33bb' and coalesce(matched_province,'')=''; -- KW 9015764231 DEX fee 140
update order_statuses set matched_province='Punjab', matched_city='Lahore' where id='9f12787f-3e2c-4f95-a40f-f9b422e9f5f1' and coalesce(matched_province,'')=''; -- KW PK-DEX205375894 DEX fee 95
update order_statuses set matched_province='Punjab' where id='95f05d12-591e-4c60-a364-f95a4219d185' and coalesce(matched_province,'')=''; -- KW PK-DEX205375892 DEX fee 140
update order_statuses set matched_province='Sindh' where id='81ff03de-77c5-400f-8b03-700c498005c2' and coalesce(matched_province,'')=''; -- KW PK-DEX205137916 DEX fee 150
update order_statuses set matched_province='Punjab' where id='5b4aa580-ee94-4bf1-8bf4-7b84d82fdedf' and coalesce(matched_province,'')=''; -- KW PK-DEX205137877 DEX fee 140
update order_statuses set matched_province='Punjab' where id='9ba43f72-4422-4f04-aae7-cc720e80cafb' and coalesce(matched_province,'')=''; -- KW 2233093800 DEX fee 140
update order_statuses set matched_province='Punjab' where id='9c3ca976-4eef-4322-af2f-3659f37c725f' and coalesce(matched_province,'')=''; -- KW PK-DEX205137803 DEX fee 140
